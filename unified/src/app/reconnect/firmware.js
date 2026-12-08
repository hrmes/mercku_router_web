import axios from 'axios';
import { getRouterWebEntry } from 'base/util/upgrade';
import { PROBE_INTERVAL_MS } from './create-controller';

const HANDOFF = 'handoffRequested';
const refusals = ['not-accepted', 'rejected'];

export function isUpgradeConnectionError(error) {
  const response = error.response;
  return !response || [401, 408, 502, 503, 504].includes(response.status) ||
    (response.status >= 500 && (!response.data?.error || response.data.error.reason === 'unavailable'));
}

export function observeFirmwareUpgrade({ http, controller, holdNavigation }, options) {
  const { id, targetIncludesSelf, selfOnly, deadline, onHandoff, onResult, onTimeout } = options;
  let handedOff = options.handedOff;
  let local = selfOnly || handedOff;
  let releaseHold = local ? holdNavigation() : null;
  let until = targetIncludesSelf && !handedOff ? HANDOFF : undefined;
  let settled;
  let interrupted = false;
  let apiAt;
  let entryAt;
  const freshAtDeadline = time => time !== undefined &&
    Math.max(deadline, Date.now()) - time <= PROBE_INTERVAL_MS;
  function release() {
    if (!releaseHold) return;
    const releaseNavigation = releaseHold;
    releaseHold = null;
    releaseNavigation();
  }

  const stop = controller.reconnect({
    timeout: Math.max(0, deadline - Date.now()) / 1000,
    delayMs: id ? 0 : PROBE_INTERVAL_MS,
    onStop(completed) {
      // A completed observation hands the hold to the result view.
      if (!completed) release();
    },
    async probe(cancelToken) {
      const ended = () => cancelToken.reason || Date.now() >= deadline;
      if (ended()) return null;
      // A new round must prove connectivity again, even if its request is
      // still in flight when the controller reaches the deadline.
      apiAt = undefined;
      entryAt = undefined;
      let receipt;
      if (id) {
        try {
          receipt = await http.operations.read(id, { cancelToken, until }).catch(error => {
            if (ended() || !until || error.response?.status !== 400) throw error;
            // Older Suite accepts only the ordinary ID query.
            until = undefined;
            return http.operations.read(id, { cancelToken });
          });
          if (ended()) return null;
          if (receipt) apiAt = Date.now();
        } catch (error) {
          if (ended()) return null;
          if (error.response?.status === 401) apiAt = Date.now();
          else if (axios.isAxiosError(error) && !error.response) interrupted = true;
        }
      }

      if (receipt?.handoffRequested === true && targetIncludesSelf && !handedOff) {
        if (!local) releaseHold = holdNavigation();
        local = true;
        handedOff = true;
        until = undefined;
        onHandoff();
      }
      if (!settled && (['settled', 'expired'].includes(receipt?.status) || refusals.includes(receipt?.status))) {
        settled = receipt;
      }

      const reload = local && (handedOff || interrupted ||
        settled?.outcome === 'completed' || settled?.reason === 'outcome-unknown');
      if (settled && (!reload || refusals.includes(settled.status))) return { receipt: settled };
      if (!local || (!settled && receipt && receipt.status !== 'unknown')) return null;

      const probeOptions = { cancelToken, propagateCancel: true, isReconnect: true, timeout: 3000 };
      try {
        await getRouterWebEntry(http, probeOptions);
        if (ended()) return null;
        entryAt = Date.now();
        // A lost submit reply can precede the reboot. Only an observed
        // interruption followed by recovery can end this wait early.
        if (settled || (!id && interrupted)) return { receipt: settled, reload: true };
      } catch (error) {
        if (ended() || id) return null;
        const entryTransportFailed = axios.isAxiosError(error) && !error.response;
        try {
          const response = await http.getRouter(undefined, probeOptions);
          if (ended()) return null;
          if (response?.data?.result?.sn) apiAt = Date.now();
        } catch (apiError) {
          if (ended()) return null;
          if (apiError.response?.status === 401) apiAt = Date.now();
        }
        if (entryTransportFailed && apiAt === undefined) interrupted = true;
      }
      return null;
    },
    onSuccess: onResult,
    onTimeout() {
      if (local && !freshAtDeadline(apiAt) && !freshAtDeadline(entryAt)) onTimeout(settled);
      else onResult({ receipt: settled, reload: local });
    },
  });

  return () => {
    if (stop) stop();
    release();
  };
}
