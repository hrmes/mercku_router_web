<template>
  <div class="unconnect">
    <div class="inner">
      <img :src="require('base/assets/images/common/img_no_network.png')" />
      <div class="text">{{ afterUpgrade ? $t('operation.firmware-reconnect') : tips }}</div>
      <div v-if="afterUpgrade" class="text">{{upgradeResult}}</div>
      <button @click="tohome"
              :disabled="connecting"
              class="btn">{{$t('trans0063')}}</button>
    </div>
  </div>
</template>
<script>
import axios from 'axios';
import { getRouterWebEntry, reloadRouterWeb } from 'base/util/upgrade';

export default {
  data: () => ({ connecting: false }),
  beforeDestroy() {
    if (this.connectionProbe) this.connectionProbe.cancel();
  },
  methods: {
    async tohome() {
      if (this.connecting) return;
      this.connecting = true;
      const probe = axios.CancelToken.source();
      this.connectionProbe = probe;
      const options = { cancelToken: probe.token, propagateCancel: true, isReconnect: true, timeout: 5000 };
      try {
        const entry = await getRouterWebEntry(this.$http, options);
        if (probe.token.reason || reloadRouterWeb(entry, this.afterUpgrade)) return;
        const { data } = await this.$http.checkLogin(undefined, options);
        if (data.result.status) {
          const response = await this.$http.getMeshMode(undefined, options);
          this.$store.commit('setMode', response.data.result.mode);
          this.$router.push({ path: '/dashboard' });
        } else this.$router.push({ path: '/login' });
      } catch (error) {
        if (!axios.isCancel(error)) this.$toast(this.$t('operation.unavailable'));
      } finally {
        this.connecting = false;
        this.connectionProbe = null;
      }
    }
  },
  computed: {
    afterUpgrade() {
      return this.$route.query.upgrade === '1';
    },
    upgradeResult() {
      const { result } = this.$route.query;
      return this.$t(['install_success', 'install_fail'].includes(result)
        ? result : 'operation.firmware-unknown');
    },
    tips() {
      const wifiName = this.$store.getters.branding.wifiName || '';
      return this.$t('trans0132').replaceAll('%s', wifiName);
    }
  }
};
</script>

<style lang="scss" scoped>
.unconnect {
  padding: 0 30px;
  flex: auto;
  min-height: 500px;
  .inner {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    flex: 1;
    border-radius: 10px;
    box-shadow: var(--common_card-boxshadow);
    background: var(--primary-bgc);
  }
  img {
    display: block;
    width: 200px;
    margin: 0 auto;
  }
  .text {
    margin-top: 20px;
  }
  .btn {
    margin: 0 auto;
    margin-top: 40px;
  }
  text-align: center;
  display: flex;
  justify-content: center;
  flex-direction: column;
}
@media screen and(max-width: 768px) {
  .unconnect {
    padding: 0;
    .inner {
      border-radius: 0;
      padding: 0 15px;
    }
  }
}
</style>
