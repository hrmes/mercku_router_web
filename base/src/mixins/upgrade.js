import axios from 'axios';

const mobileWidth = 768;
const UPGRADE_WAIT_MS = 900000;

export default {
  data() {
    return {
      isRetitleFixed: false,
      nodesInfoMarginTop: 0
    };
  },
  mounted() {
    window.addEventListener('scroll', this.scrollHandler, true);
    window.addEventListener('resize', this.resizeHandler);
  },
  beforeDestroy() {
    if (this.firmwareSubmit) this.firmwareSubmit.cancel();
    window.removeEventListener('scroll', this.scrollHandler, true);
    window.removeEventListener('resize', this.resizeHandler);
  },
  methods: {
    async submitObservedUpgrade(params, targetIncludesSelf, onAccepted) {
      if (this.firmwareSubmit) return;
      const selfOnly = targetIncludesSelf && params.node_ids.length === 1;
      const release = selfOnly ? this.$holdFirmwareNavigation() : () => {};
      const source = axios.CancelToken.source();
      this.firmwareSubmit = source;
      const deadline = Date.now() + UPGRADE_WAIT_MS;
      const observe = (data = {}) => onAccepted({
        id: data.async?.id || data.result?.request_id,
        handedOff: targetIncludesSelf && data.result?.message === 'Upgrade requested',
        selfOnly,
        targetIncludesSelf,
        deadline
      });
      try {
        const { data } = await this.$http.upgradeMeshNode(params, {
          cancelToken: source.token, propagateCancel: true, firmwareSubmit: true, hideToast: true
        });
        if (source.token.reason) return;
        if (data.async?.id || data.result?.pending ||
            (targetIncludesSelf && data.result?.message === 'Upgrade requested')) observe(data);
        else onAccepted(null); // Compatibility with firmware without Operations.
      } catch (error) {
        if (source.token.reason) return;
        const response = error.response;
        const data = response?.data;
        if (data?.async?.id && data.error?.reason === 'outcome-unknown') observe(data);
        else if (selfOnly && (!response || ([502, 503, 504].includes(response.status) && !data?.error))) {
          // The HTTP reply was lost. Without an ID only reachability is observable.
          observe();
        } else {
          this.$toast(data?.error?.message || this.$t('trans0296'));
        }
      } finally {
        this.firmwareSubmit = null;
        this.$nextTick(release);
      }
    },
    resizeHandler() {
      if (document.body.clientWidth > mobileWidth) {
        this.isRetitleFixed = false;
      } else {
        this.scrollHandler();
      }
    },
    scrollHandler() {
      let flag = false;
      if (this.$refs.renodes && document.body.clientWidth <= mobileWidth) {
        const { top } = this.$refs.renodes.getBoundingClientRect();
        flag = top <= 65;
        const { height } = this.$refs.retitle.getBoundingClientRect();
        this.nodesInfoMarginTop = height;
      }
      this.$nextTick(() => {
        this.isRetitleFixed = flag;
      });
    }
  }
};
