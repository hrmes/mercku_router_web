/* eslint-disable no-use-before-define */
/** Wire and mount the profile-driven Vue application. */
import Vue from 'vue';
import VueRouter from 'vue-router';
import axios from 'axios';

import toast from 'base/component/toast/index';
import dialog from 'base/component/dialog/index';
import loading from 'base/component/loading/index';
import registerComponents from './register-components';
import { installBasePageFormatters } from './base-page-formatters';

import { createStore } from './store';
import { createHttp } from './http';
import { operationError } from './http/operations';
import { errorMessageKey, isPasswordRejection } from './http/error-message';
import { UnifiedI18n } from './i18n';
import { setCurrentI18n } from '../i18n';
import { setCurrentStore } from '../store';
import { createReconnectController } from './reconnect/create-controller';
import { isUpgradeConnectionError, observeFirmwareUpgrade } from './reconnect/firmware';
import { createRouteConfig, ROUTER_BASE } from './router/create-router';
import { installGuards } from './router/guards';
import { applyBranding } from './branding/apply-branding';
import App from './App.vue';

Vue.use(VueRouter);

/**
 * Build the unified Vue application and mount it on `#web`.
 *
 * @param {Object} runtimeContext  frozen AppRuntimeContext (from bootstrap)
 * @param {Object} [overrides]     test-only overrides (store/router/etc.)
 * @returns {Object} the mounted Vue instance
 */
export function createApp(runtimeContext, overrides = {}) {
  if (!runtimeContext || !Object.isFrozen(runtimeContext)) {
    throw new TypeError('createApp: expected a frozen AppRuntimeContext');
  }

  const store = overrides.store || createStore();
  store.commit('setRuntimeContext', runtimeContext);
  setCurrentStore(store);

  const http = overrides.http || createHttp({ store });
  const i18nInstance = overrides.i18n || new UnifiedI18n(runtimeContext);
  setCurrentI18n(i18nInstance);
  const router = overrides.router || buildRouter(runtimeContext, store, http);

  const reconnectController = createReconnectController({
    http,
    behavior: runtimeContext.behavior,
    store,
  });
  const firmwareNavigationHolds = new Set();
  function holdFirmwareNavigation() {
    const hold = {};
    firmwareNavigationHolds.add(hold);
    return () => firmwareNavigationHolds.delete(hold);
  }

  const translate = key => i18nInstance.translate(key);
  function showOperationError(data) {
    const error = data.error || {};
    const operation = data.async;
    if (error.reason === 'outcome-unknown' && operation) {
      dialog.confirm({
        message: translate(errorMessageKey(error)),
        okText: translate('operation.check'),
        cancelText: translate('trans0025'),
        callback: {
          ok: () => {
            const stop = http.onOperationWaiting(operation.id);
            http.waitForOperation(operation.id)
              .then(() => toast(translate('operation.completed'), 2000, 'success'))
              .catch(err => {
                if (!axios.isCancel(err)) {
                  showOperationError((err.response && err.response.data) || data);
                }
              })
              .finally(stop);
          },
        },
      });
    } else toast(translate(errorMessageKey(error)));
  }
  let waiting = 0;
  let loadingGeneration = 0;
  http.onOperationWaiting = () => {
    const generation = loadingGeneration;
    waiting += 1;
    loading.open({ title: translate('operation.applying') });
    if (loading.instance) loading.instance.title = translate('operation.applying');
    let stopped = false;
    return () => {
      if (stopped || generation !== loadingGeneration) return;
      stopped = true;
      waiting = Math.max(0, waiting - 1);
      if (!waiting) loading.close();
    };
  };

  http.setExHandler((err, options) => {
    const opts = options || {};
    const { response } = err;
    if (axios.isCancel(err) || (firmwareNavigationHolds.size && isUpgradeConnectionError(err))) {
      throw err;
    }
    if (response) {
      const { status, data } = response;
      const method = opts.data && opts.data.method;
      if (status === 401 || (status === 403 && method && method.startsWith('router.ssh.'))) {
        http.clearSshRoot();
      }
      if (status === 401) {
        if (!opts.recoverySession) redirectToLogin();
        throw opts.firmwareSubmit || opts.recoverySession ? err : data;
      }
      const { error } = data || {};
      if (error) {
        const passwordError = opts.data && opts.data.method === 'router.login' &&
          isPasswordRejection(data);
        if (!opts.hideToast && !passwordError) showOperationError(data);
      } else if (!opts.isReconnect) {
        if (process.env.VUE_APP_OFFLINE_PREVIEW !== '1') {
          router.push({ path: '/unconnect' });
        }
      }
      throw opts.firmwareSubmit ? err : data;
    }
    // A transport failure is not evidence of a wrong password.
    if (opts.data && opts.data.method === 'router.login') {
      const data = { error: { code: 109999, reason: 'unavailable' } };
      if (!opts.hideToast) showOperationError(data);
      throw data;
    }
    // No response (timeout / network error) — redirect to unconnect page
    if (!opts.isReconnect && process.env.VUE_APP_OFFLINE_PREVIEW !== '1') {
      router.push({ path: '/unconnect' });
    }
    throw err;
  });

  Vue.prototype.$loading = {
    ...loading,
    open: options => loading.open(options),
    close: () => { if (!waiting) loading.close(); },
  };
  Vue.prototype.$toast = toast;
  Vue.prototype.$dialog = dialog;
  Vue.prototype.$http = http;
  Vue.prototype.$holdFirmwareNavigation = holdFirmwareNavigation;
  Vue.prototype.$observeFirmwareUpgrade = opts => observeFirmwareUpgrade({
    http, controller: reconnectController, holdNavigation: holdFirmwareNavigation,
  }, opts);
  Vue.prototype.changeLanguage = i18nInstance.changeLanguage.bind(i18nInstance);
  let stopReconnectLoading = () => {};
  Vue.prototype.$reconnect = (opts = {}) => {
    stopReconnectLoading();
    const adapted = adaptReconnectOpts(opts);
    const stop = opts.operation && opts.showLoading !== false
      ? http.onOperationWaiting(opts.operation.id) : () => {};
    stopReconnectLoading = stop;
    reconnectController.reconnect({
      ...adapted,
      operation: opts.operation,
      onSuccess: () => { stop(); adapted.onSuccess(); },
      onTimeout: () => {
        stop(); adapted.onTimeout();
      },
      onError: error => {
        stop(); adapted.onError(error);
        const data = (error.response && error.response.data) ||
          operationError(opts.operation.id).response.data;
        showOperationError(data);
      },
    });
  };
  Vue.prototype.$upgrade = (opts = {}) => (
    reconnectController.upgrade(adaptReconnectOpts(opts))
  );
  router.beforeEach((to, from, next) => {
    store.commit('clearToken');
    reconnectController.cancel();
    stopReconnectLoading();
    loadingGeneration += 1;
    waiting = 0; loading.close();
    if (!from.matched.length && to.path === '/dashboard' && to.query['web-reconnect']) {
      // The new document owns the session probe and dashboard initialization.
      // Remove the navigation marker before entering the destination.
      http.checkLogin(undefined, { isReconnect: true, recoverySession: true, hideToast: true })
        .then(({ data }) => {
          const session = data.result;
          if (session.role) store.commit('setRole', session.role);
          next({ path: session.status ? '/dashboard' : '/login', replace: true });
        })
        .catch(error => {
          next({ path: error.response?.status === 401 ? '/login' : '/unconnect', replace: true });
        });
    } else next();
  });
  router.afterEach(() => firmwareNavigationHolds.clear());
  installBasePageFormatters(Vue, i18nInstance);

  registerComponents(Vue);

  let removeViewportListener = () => {};
  if (typeof window !== 'undefined') {
    const updateViewport = () => store.commit('setIsMobile', window.innerWidth <= 768);
    updateViewport();
    window.addEventListener('resize', updateViewport);
    removeViewportListener = () => window.removeEventListener('resize', updateViewport);
  }

  applyBranding(
    { branding: runtimeContext.branding },
    typeof document !== 'undefined' ? document : undefined
  );

  const app = new Vue({
    el: '#web',
    i18n: i18nInstance.i18n,
    router,
    store,
    beforeDestroy() {
      removeViewportListener();
      reconnectController.dispose();
      firmwareNavigationHolds.clear();
      stopReconnectLoading();
    },
    render: (h) => h(App),
  });
  return app;
}

function buildRouter(runtimeContext, store, http) {
  const routes = createRouteConfig(runtimeContext);
  const router = new VueRouter({ mode: 'history', base: ROUTER_BASE, routes });
  // Ordinary login and a restored document share the existing session API.
  // A direct SSH URL must finish that check before the first navigation.
  const refreshSession = () => http.checkLogin(undefined, {
    isReconnect: true, recoverySession: true, hideToast: true,
  }).then(({ data }) => {
    if (data.result.status && data.result.role) store.commit('setRole', data.result.role);
  }).catch(() => http.clearSshRoot());
  router.beforeEach((to, from, next) => {
    if (!from.matched.length && to.name === 'ssh') refreshSession().then(() => next());
    else next();
  });
  router.afterEach((to, from) => {
    if (to.name === 'login') http.clearSshRoot();
    else if (to.name !== 'ssh' && !to.query['web-reconnect'] && store.state.role === 'super' &&
        (!from.matched.length || from.name === 'login')) refreshSession();
  });
  installGuards(
    router,
    runtimeContext,
    () => store.state.role,
    () => store.state.mode,
    () => store.state.sshRoot
  );
  return router;
}

/**
 * Adapt legacy reconnect/upgrade option shape to the controller's
 * `{ timeout, delayMs, onSuccess, onTimeout, onError }` contract.
 *
 * Legacy callers use `delayTime` in seconds and lower-case callback names.
 * onerror only cleans page-local UI; the public layer owns operation messages.
 */
function adaptReconnectOpts(opts) {
  const hasExplicitDelayMs = typeof opts.delayMs === 'number';
  let delayMs = hasExplicitDelayMs ? opts.delayMs : 0;
  if (!hasExplicitDelayMs && typeof opts.delayTime === 'number') {
    delayMs = opts.delayTime * 1000;
  }
  return {
    timeout: opts.timeout,
    delayMs,
    onSuccess: typeof opts.onsuccess === 'function' ? opts.onsuccess : () => {},
    onTimeout: typeof opts.ontimeout === 'function' ? opts.ontimeout : () => {},
    onError: typeof opts.onerror === 'function' ? opts.onerror : () => {},
  };
}

function redirectToLogin() {
  if (typeof window === 'undefined' || !window.location) return;
  if (!window.location.href.includes('login')) {
    window.location.href = '/';
  }
}

export default createApp;
