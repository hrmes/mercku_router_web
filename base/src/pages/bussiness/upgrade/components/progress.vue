<template>
  <transition name="upgrade"
              @after-leave="afterLeave">
    <div class="mk-upgrade"
         v-if="visible">
      <div class="mk-upgrade__shadow"></div>
      <div class="mk-upgrade-body">
        <div class="mk-upgrade-header">
          <img v-if="upgradeCompleted"
               class="mk-upgrade-header__close"
               @click="dismiss"
               :src="require('base/assets/images/icon/ic_close_gray.png')" />
        </div>
        <div class="mk-upgrade-content">
          <div class="mk-upgrade-content__title">{{ title }}</div>
          <div v-if="upgradeDescriptionVisible"
               class="mk-upgrade-content__description">
            <img :src="require('base/assets/images/icon/ic_default_error.png')" />
            <span>{{ translate('trans0213') }}</span>
          </div>

          <div class="mk-upgrade-node">
            <img class="mk-upgrade-node__img"
                 :src="getNodeImage(node.sn)" />
            <div class="mk-upgrade-node__name">{{node.name}}</div>
            <div class="mk-upgrade-node__sn">
              <label class="with-colon">{{translate('trans0252')}}:</label>
              <span>{{node.sn}}</span>
            </div>
            <div v-if="!firmware || !success || runningVersion" class="mk-upgrade-node__version">
              <label class="with-colon">{{translate('trans0342')}}:</label>
              <span>{{displayedVersion}}</span>
            </div>
          </div>

          <div class="mk-upgrade-result">
            <div v-if="installTimeout && !firmware"
                 class="mk-upgrade-result__description">
              <div class="mk-upgrade-result__title">
                {{ translate('trans0645') }}
              </div>
              <ul class="mk-upgrade-reasons reset-ul">
                <li class="mk-upgrade-reason">{{ translate('trans0648') }}</li>
                <li class="mk-upgrade-reason">{{ translate('trans0649') }}</li>
              </ul>
            </div>
            <div class="mk-upgrade-result__img">
              <m-spinner color="#d6001c"
                         :size="30"
                         v-if="status === Statuses.installing || status === Statuses.preparing"></m-spinner>
              <m-loading :size="30"
                         v-if="status === Statuses.downloading"></m-loading>
              <img v-if="
                  status === Statuses.download_fail ||
                    status === Statuses.install_fail
                "
                   :src="require('base/assets/images/icon/ic_upgrade_failed.png')" />
              <img v-if="status === Statuses.install_success"
                   :src="require('base/assets/images/icon/ic_upgrade_successful.png')" />
              <img v-if="status === Statuses.install_timeout"
                   :src="require('base/assets/images/icon/ic_upgrade_hint.png')" />
            </div>
            <div class="mk-upgrade-result__status" role="status">{{ resultText }}</div>
            <p v-if="reloadError" role="alert">{{ $t('operation.firmware-entry-unavailable') }}</p>
            <button v-if="reloadResult" class="btn mk-upgrade-result__continue"
                    :disabled="reloading" @click="reload">
              {{ translate('trans0024') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>
<script>
import axios from 'axios';
import { getNodeImage } from 'base/mixins/router-model';
import mSpinner from 'base/component/spinner/index.vue';
import mLoading from 'base/component/loading/loading-canvas.vue';
import { compareVersion } from 'base/util/util';
import { getRouterWebEntry, reloadRouterWeb } from 'base/util/upgrade';
import i18nInstance from '@/i18n';

const Statuses = {
  preparing: 'preparing',
  downloading: 'downloading',
  installing: 'installing',
  download_fail: 'download_fail',
  install_fail: 'install_fail',
  install_success: 'install_success',
  install_timeout: 'install_timeout'
};

function installationStatus(receipt) {
  if (['not-accepted', 'rejected'].includes(receipt?.status)) return Statuses.install_fail;
  if (receipt?.status === 'settled' && receipt.outcome === 'completed') return Statuses.install_success;
  if (receipt?.status === 'settled' && receipt.outcome === 'failed' && receipt.reason !== 'outcome-unknown') {
    return Statuses.install_fail;
  }
  return Statuses.install_timeout;
}

export default {
  props: {
    visible: {
      type: Boolean,
      default: false
    },
    firmware: Object,
    offline: Boolean,
    targetNode: Object
  },
  data() {
    return {
      Statuses,
      status: '',
      node: {
        sn: '',
        name: '',
        is_gw: false,
        version: {
          current: ''
        }
      },
      preStatus: '',
      preVersion: '',
      runningVersion: '',
      timer: null,
      legacyReconnectTimer: null,
      reloadResult: false,
      reloading: false,
      reloadError: false,
      pageActive: true
    };
  },
  components: {
    mSpinner,
    mLoading
  },
  mixins: [getNodeImage],
  computed: {
    installTimeout() {
      return this.status === Statuses.install_timeout;
    },
    resultText() {
      if (this.firmware && this.installTimeout) return this.$t('operation.firmware-unknown');
      if (this.status === Statuses.preparing) return this.$t('operation.firmware-preparing');
      return this.translate(this.status);
    },
    title() {
      let text = '';
      switch (this.status) {
        case Statuses.downloading:
        case Statuses.preparing:
        case Statuses.download_fail:
        case Statuses.installing:
          text = this.translate('trans0385');
          break;
        case Statuses.install_fail:
        case Statuses.install_success:
        case Statuses.install_timeout:
          text = this.translate('trans0603');
          break;
        default:
          text = '';
      }
      return text;
    },
    upgradeDescriptionVisible() {
      if (this.firmware && !this.firmware.targetIncludesSelf) return false;
      return (
        this.status === Statuses.downloading ||
        this.status === Statuses.preparing ||
        this.status === Statuses.download_fail ||
        this.status === Statuses.installing
      );
    },
    upgradeCompleted() {
      return (
        this.status === Statuses.download_fail ||
        this.status === Statuses.install_fail ||
        this.status === Statuses.install_success ||
        this.status === Statuses.install_timeout
      );
    },
    success() {
      return this.status === Statuses.install_success;
    },
    displayedVersion() {
      return this.firmware && this.success ? this.runningVersion : this.node.version?.current;
    }
  },
  watch: {
    visible: {
      immediate: true,
      handler(visible) {
        this.stopObservation();
        if (!visible) return;
        if (this.firmware) this.observeUpgrade();
        else this.getNodeUpgrading();
      }
    }
  },
  beforeDestroy() {
    this.pageActive = false;
    this.stopObservation();
  },
  methods: {
    translate(...args) {
      return i18nInstance.translate(args);
    },
    afterLeave() {
      // const { parentNode } = this.$el;
      // parentNode.removeChild(this.$el);
      this.$emit('after-close', this.success);
    },
    async reload() {
      if (this.reloading) return;
      this.reloading = true;
      this.reloadError = false;
      const probe = axios.CancelToken.source();
      this.reloadProbe = probe;
      try {
        // The probe that ended observation can be stale by confirmation time.
        const entry = await getRouterWebEntry(this.$http, {
          cancelToken: probe.token, propagateCancel: true, timeout: 3000
        });
        if (!probe.token.reason) reloadRouterWeb(entry, true);
      } catch (error) {
        if (!probe.token.reason) this.reloadError = true;
      } finally {
        if (this.reloadProbe === probe) {
          this.reloading = false;
          this.reloadProbe = null;
        }
      }
    },
    dismiss() {
      this.stopObservation();
      this.$emit('update:visible', false);
    },
    stopObservation() {
      clearTimeout(this.timer);
      clearInterval(this.legacyReconnectTimer);
      if (this.stopFirmwareObservation) this.stopFirmwareObservation();
      this.stopFirmwareObservation = null;
      if (this.versionProbe) this.versionProbe.cancel();
      this.versionProbe = null;
      if (this.reloadProbe) this.reloadProbe.cancel();
      this.reloadProbe = null;
      this.reloading = false;
    },
    observeUpgrade() {
      this.node = this.targetNode;
      this.runningVersion = '';
      this.reloadResult = false;
      this.reloadError = false;
      this.status = this.offline ? Statuses.preparing : Statuses.downloading;
      if (this.firmware.handedOff) this.status = Statuses.installing;
      this.stopFirmwareObservation = this.$observeFirmwareUpgrade({
        ...this.firmware,
        onHandoff: () => { this.status = Statuses.installing; },
        onTimeout: receipt => {
          const query = { upgrade: '1' };
          const status = installationStatus(receipt);
          if (status !== Statuses.install_timeout) query.result = status;
          this.$router.push({ path: '/unconnect', query });
        },
        onResult: ({ receipt, reload }) => {
          this.status = installationStatus(receipt);
          this.reloadResult = Boolean(reload);
          if (this.success) this.readRunningVersion(this.node);
        }
      });
    },
    async readRunningVersion(target) {
      const probe = axios.CancelToken.source();
      this.versionProbe = probe;
      const options = {
        cancelToken: probe.token, propagateCancel: true, timeout: 3000,
        isReconnect: true, recoverySession: true, hideToast: true
      };
      try {
        const { data } = target.isGW
          ? await this.$http.getRouter(undefined, options)
          : await this.$http.getMeshNode(undefined, options);
        if (probe.token.reason) return;
        const node = target.isGW ? data.result : data.result?.find(item => item.sn === target.sn);
        if (node?.sn !== target.sn) return;
        const version = node.version?.current;
        // The mesh view can still carry a pre-upgrade sample after the receipt settles.
        if (!target.isGW && (node.status !== 'online' || version === target.version?.current)) return;
        if (typeof version === 'string' && /^v?\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version) &&
            version !== '0.0.0') this.runningVersion = version;
      } catch {
        // Version readback is optional on an already-settled upgrade.
      } finally {
        if (this.versionProbe === probe) this.versionProbe = null;
      }
    },
    getNodeUpgrading() {
      this.$http.getMeshNode().then(res => {
        if (!this.pageActive || !this.visible) return;
        const nodes = res.data.result;
        console.log('getMeshNode');
        console.log('nodes is ', nodes);
        [this.node] = nodes.filter(n => {
          if (n.status === Statuses.downloading || n.status === Statuses.installing) {
            return true;
          }
          return false;
        });
        console.log('node is:', this.node);
        if (!this.node) {
          // 升级已经结束了，需要退出等待
          this.dismiss();
        } else {
          this.status = this.node.status;
          this.preStatus = this.node.status;
          this.preVersion = this.node.version.current;
          this.checkNodeStatus();
        }
      });
    },
    checkNodeStatus() {
      clearTimeout(this.timer);
      this.timer = null;
      this.$http
        .getMeshNode(null, {
          noRedirect: true
        })
        .then(res => {
          if (!this.pageActive || !this.visible) return;
          const nodes = res.data.result;
          if (!nodes) {
            if (this.pageActive) {
              this.timer = setTimeout(() => {
                this.checkNodeStatus();
              }, 5000);
            }
            return;
          }
          const [node] = nodes.filter(n => n.sn === this.node.sn);
          if (!node) {
            return;
          }
          this.node = node;
          // 状态已经变更
          if (node.status !== this.preStatus) {
            // 前一个状态是downloading，但是现在不是安装中，表示下载失败了
            if (this.preStatus === Statuses.downloading) {
              if (node.status !== Statuses.installing) {
                this.status = Statuses.download_fail;
              } else {
                this.status = Statuses.installing;
                this.preStatus = Statuses.installing;
              }
            } else if (this.preStatus === Statuses.installing) {
              if (compareVersion(this.preVersion, node.version.current)) {
                this.status = Statuses.install_success;
              } else {
                this.status = Statuses.install_fail;
              }
            }
          }
          if (
            (node.status === Statuses.downloading || node.status === Statuses.installing) &&
            this.pageActive
          ) {
            this.timer = setTimeout(() => {
              this.checkNodeStatus();
            }, 5000);
          }
        })
        .catch(err => {
          if (!this.pageActive || !this.visible) return;
          console.log('in catch......', err);
          if (this.node.is_gw) {
            // 这种情况是gw重启了，需要定时去检查gw是否重启完成
            let timeout = 600000;
            const interval = 5000;
            let responsed = true;

            this.legacyReconnectTimer = setInterval(() => {
              timeout -= interval;
              if (timeout <= 0) {
                clearInterval(this.legacyReconnectTimer);
                this.status = Statuses.install_timeout;
                return;
              }
              if (responsed) {
                responsed = false;
                this.$http
                  .getRouter(null, {
                    noRedirect: true
                  })
                  .then(res => {
                    if (!this.pageActive || !this.visible) return;
                    responsed = true;
                    const node = res.data.result;
                    this.node = node;
                    if (compareVersion(this.preVersion, node.version.current)) {
                      this.status = Statuses.install_success;
                    } else {
                      this.status = Statuses.install_fail;
                    }
                    clearInterval(this.legacyReconnectTimer);
                  })
                  .catch(() => {
                    responsed = true;
                  });
              }
            }, interval);
          } else if (this.pageActive) {
            // 有时候api会出现莫名其妙的错误，做兼容处理
            this.timer = setTimeout(() => {
              this.checkNodeStatus();
            }, 5000);
          }
        });
    }
  }
};
</script>
<style lang="scss">
.mk-upgrade {
  position: fixed;
  top: 0;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: var(--z-index_dialog);
  display: flex;
  justify-content: center;
  align-items: center;
  &.upgrade-enter {
    opacity: 0;
  }
  &.upgrade-enter-active {
    transition: all 0.3s ease-in;
  }
  &.upgrade-leave-active {
    opacity: 0;
    transition: all 0.3s ease-out;
  }
  .mk-upgrade__shadow {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.8);
    z-index: -1;
  }

  .mk-upgrade-body {
    padding: 15px;
    .mk-upgrade-header {
      .mk-upgrade-header__close {
        width: 24px;
        display: block;
        height: 24px;
        cursor: pointer;
        margin-left: auto;
      }
    }
    .mk-upgrade-content {
      margin-top: 10px;
      padding: 0 45px;
      .mk-upgrade-content__title {
        text-align: center;
        font-size: 14px;
        font-weight: bold;
        color: var(--text_default-color);
      }
      .mk-upgrade-content__description {
        display: flex;
        margin-top: 5px;
        img {
          width: 17px;
          height: 17px;
          flex-shrink: 0;
          display: block;
          margin-top: 1px;
        }
        span {
          font-size: 12px;
          margin-left: 5px;
        }
      }
      .mk-upgrade-node {
        margin-top: 20px;

        .mk-upgrade-node__img {
          width: 100px;
          height: 100px;
          margin: 0 auto;
          display: block;
        }
        .mk-upgrade-node__name {
          text-align: center;
          font-size: 16px;
          font-weight: bold;
          color: var(--text_default-color);
          line-height: 16px;
          height: 16px;
          margin-top: 10px;
        }
        .mk-upgrade-node__sn {
          font-size: 12px;
          text-align: center;
          margin-top: 5px;
        }
        .mk-upgrade-node__version {
          font-size: 12px;
          text-align: center;
          margin-top: 5px;
        }
      }
      .mk-upgrade-result {
        text-align: center;
        margin-top: 40px;
        margin-bottom: 45px;
        .mk-upgrade-result__img {
          margin-top: 40px;
          img {
            width: 30px;
          }
        }
        .mk-upgrade-result__status {
          font-size: 12px;
          font-weight: bold;
        }
        .mk-upgrade-result__continue {
          margin: 20px auto 0;
        }
        .mk-upgrade-result__description {
          .mk-upgrade-result__title {
            text-align: left;
            font-size: 12px;
            font-weight: bold;
          }
          .mk-upgrade-reasons {
            padding-left: 20px;
            // list-style: none;
            text-align: left;
            margin-top: 10px;
            font-size: 12px;
          }
        }
      }
    }
    background: var(--progress-bgc);
    width: 420px;
    border-radius: 10px;
  }
}
@media screen and (max-width: 767px) {
  .mk-upgrade {
    .mk-upgrade-body {
      width: 320px;
      .mk-upgrade-content {
        padding: 0 20px;
        .mk-upgrade-result {
          margin-bottom: 25px;
        }
      }
    }
  }
}
</style>
