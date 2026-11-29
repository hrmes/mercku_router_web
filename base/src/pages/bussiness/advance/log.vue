<template>
  <div class="page page__log">
    <div v-if="$store.state.isMobile"
         class="page-header">
      {{$t('trans0421')}}
    </div>
    <div class="page-content">
      <div class="page-content__main">
        <div class="form"
             data-e2e="log-form">
          <div class="form-item">
            <m-switch v-if="typeof enabled === 'boolean'"
                      :label="$t('trans0462')"
                      data-e2e="log-enabled-switch"
                      v-model="enabled"
                      @change="updateEnabled"></m-switch>
            <div v-else-if="enabled === null">
              <span role="status">{{$t('trans0345')}}</span>
              <button class="btn btn-small" @click="getSyslogEnabled">{{$t('trans0481')}}</button>
            </div>
            <div class="btn-wrap"
                 v-if="enabled">
              <button class="btn btn-small"
                      data-e2e="log-refresh"
                      @click="getSyslog">{{$t('trans0481')}}</button>
            </div>
          </div>
          <div class="log-container"
               data-e2e="log-container"
               v-show="enabled">
            <pre>{{previous}}</pre>
            <pre class="increase"
                 :class="{'not-empty':increase}">{{increase}}</pre>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
<script>
export default {
  data() {
    return {
      enabled: undefined,
      previousArray: [],
      increaseArray: [],
      scrollbarOption: {
        stopPropagation: true
      }
    };
  },
  computed: {
    previous() {
      return this.previousArray.join('\n');
    },
    increase() {
      return this.increaseArray.join('\n');
    }
  },
  mounted() {
    this.getSyslogEnabled();
  },
  methods: {
    scrollTo(el, x = 0, y = 0) {
      if (el.scrollTo) {
        el.scrollTo(x, y);
      } else {
        el.scrollLeft = x;
        el.scrollTop = y;
      }
    },
    async updateEnabled() {
      const enabled = this.enabled;
      this.$loading.open();
      try {
        const response = await this.$http.updateSyslogEnabled({ enabled }, { isReconnect: true });
        const result = response?.data?.result;
        if (response?.data?.error || (result !== true && result?.status !== true)) {
          throw Error('Syslog update outcome unavailable');
        }
        await this.showSyslogState(enabled);
      } catch (error) {
        console.error('An error occurred:', error);
        await this.readSyslogEnabled();
      } finally {
        this.$loading.close();
      }
    },
    async showSyslogState(enabled) {
      this.enabled = enabled;
      if (enabled === true) {
        await this.getSyslog();
      } else {
        this.previousArray = [];
        this.increaseArray = [];
      }
    },
    async readSyslogEnabled() {
      let enabled = null;
      try {
        const response = await this.$http.getSyslogEnabled(undefined, { isReconnect: true, hideToast: true });
        const value = response?.data?.result?.enabled;
        if (typeof value === 'boolean') enabled = value;
      } catch (error) {
        console.error('An error occurred:', error);
      }
      await this.showSyslogState(enabled);
    },
    async getSyslog() {
      try {
        const response = await this.$http.getSysLog();
        if (response?.syslogDisabled) {
          await this.showSyslogState(false);
        } else if (this.enabled && typeof response?.data === 'string') {
          this.getIncremental([...this.previousArray, ...this.increaseArray], response.data);
        }
      } catch (error) {
        console.error('An error occurred:', error);
      }
    },
    getIncremental(preArray, nowStr) {
      const nowArray = nowStr.split('\n').filter(n => n !== '');
      if (!preArray.length) {
        this.previousArray = [];
        this.increaseArray = nowArray;
      } else {
        const preStart = preArray[0];
        const preEnd = preArray[preArray.length - 1];
        // 全包含
        if (nowArray.includes(preStart) && nowArray.includes(preEnd)) {
          this.previousArray = preArray;
          const index = nowArray.lastIndexOf(preEnd);
          this.increaseArray = nowArray.slice(index + 1);
        } else {
          // 部分包含,首先找到包含的起始位置
          const index = nowArray.lastIndexOf(preEnd);
          if (index === -1) {
            this.previousArray = preArray;
            this.increaseArray = nowArray;
          } else {
            this.previousArray = preArray;
            this.increaseArray = nowArray.slice(index + 1);
          }
        }
      }
      this.$nextTick(() => {
        const el = this.$el.querySelector('.increase');
        const wrap = this.$el.querySelector('.log-container');
        const offset = el.offsetTop;
        this.scrollTo(wrap, 0, offset);
      });
    },
    async getSyslogEnabled() {
      this.$loading.open();
      try {
        await this.readSyslogEnabled();
      } finally {
        this.$loading.close();
      }
    }
  }
};
</script>
<style lang="scss">
.page__log {
  .form {
    .mk-switch__label {
      margin-right: 10px !important;
    }
  }
}
</style>
<style lang="scss" scoped>
.page {
  .page-content {
    .page-content__main {
      padding-bottom: 20px;
    }
  }
}

.form {
  width: 100%;
  flex: 1;
  display: flex;
  flex-direction: column;
  height: 100%;
  .form-item {
    display: flex;
    justify-content: space-between;
    height: 30px;
  }
  .log-container {
    display: flex;
    flex-direction: column;
    border-radius: 4px;
    border: solid 1px #bdbdbd;
    flex: 1;
    padding: 10px;
    position: relative;
    max-height: 80vh;
    overflow-x: hidden;
    pre {
      width: 75vw;
      margin: 0;
      font-family: 'Courier New', Courier, monospace;
      color: var(--text_default-color);
      white-space: pre-wrap;
      word-wrap: break-word;
      font-weight: 600;
      @media screen and(min-width:1441px) {
        width: 100%;
      }
      &:first-child {
        color: var(--text_gery-color);
      }
    }
  }
}
@media screen and(max-width:768px) {
  .page-content {
    .form {
      .log-container {
        max-height: 67vh;
      }
      pre {
        position: relative;
      }
    }
  }
}
</style>
