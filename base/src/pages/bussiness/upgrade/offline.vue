<template>
  <div class="page"
       data-e2e="offline-upgrade-page">
    <div v-if="$store.state.isMobile" class="page-header">
      {{ $t('trans0204') }}
    </div>
    <div class="page-content"
         :aria-busy="isBlocking"
         :inert="isBlocking ? '' : null">
      <div class="page-content__main">
        <div class="form">
          <div class="description"
               data-e2e="offline-upgrade-description">
            <p>
              1.
              <span>{{ $t('trans0332') }}&nbsp;</span>
              <a
                class="btn-text text-primary"
                :href="transWebsite('trans0338')"
                target="_blank"
              >
                {{ transWebsite('trans0338') }}</a
              >
              <span>&nbsp;{{ $t('trans0377') }}</span>
            </p>
            <p>
              2.
              <span>{{ $t('trans0339') }}</span>
            </p>
            <p>
              3.
              <span>{{ $t('trans0348') }}</span>
            </p>
          </div>
          <div class="upload"
               data-e2e="offline-upgrade-upload">
            <m-upload
              ref="uploader"
              dragable
              :onChange="onChange"
              :onCancel="onCancel"
              :beforeUpload="beforeUpload"
              :request="upload"
              :packageInfo="packageInfo"
              :label="$t('trans0339')"
              :accept="accept"
            />
          </div>
          <div
            class="nodes-wrapper"
            v-if="uploadStatus === UploadStatus.success && hasUpgradablityNodes"
            data-e2e="offline-upgrade-nodes"
            ref="renodes"
          >
            <div
              class="retitle"
              :class="{
                'retitle--fixed': isRetitleFixed
              }"
              ref="retitle"
            >
              {{ $t('trans0333') }}
              <div v-if="$store.state.isMobile" class="retitle__btn-wrap">
                <button
                  @click="upgrade()"
                  :disabled="isBlocking || upgraded"
                  class="btn btn-small retitle__btn"
                  data-e2e="offline-upgrade-submit"
                >
                  {{ $t('trans0225') }}
                </button>
              </div>
            </div>
            <div
              class="nodes-info"
              :style="{
                'margin-top': isRetitleFixed ? `${nodesInfoMarginTop}px` : 0
              }"
            >
              <div
                v-for="node in localNodesOrdered"
                :key="node.sn"
                class="node"
                data-e2e="offline-upgrade-node"
              >
                <div class="message" @click="check(node)">
                  <m-checkbox :readonly="true" v-model="node.checked" />
                  <div class="img-container">
                    <img :src="getNodeImage(node)" />
                  </div>
                  <div class="info-container">
                    <div class="node-name">
                      <p>{{ node.name }}</p>
                    </div>
                    <p class="node-sn">
                      <label class="with-colon">{{ $t('trans0252') }}:</label>
                      <span>{{ node.sn }}</span>
                    </p>
                    <p class="node-version">
                      <label class="with-colon">{{ $t('trans0209') }}:</label>
                      <span>{{ node.version.current }}</span>
                    </p>
                    <div class="badges">
                      <m-tag v-if="node.isGW" class="gateway">{{
                        $t('trans0153')
                      }}</m-tag>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div
            class="description-wrapper"
            v-if="
              uploadStatus === UploadStatus.success && !hasUpgradablityNodes
            "
            data-e2e="offline-upgrade-empty"
          >
            <p>
              <img src="../../../assets/images/icon/ic_hint.png" alt="" />
              {{ $t('trans0336') }}
            </p>
            <p>{{ $t('trans0337') }}</p>
            <p>{{ $t('trans0335') }}</p>
          </div>
        </div>
      </div>
      <div
        class="page-content__bottom"
        v-if="
          !$store.state.isMobile &&
          uploadStatus === UploadStatus.success &&
          hasUpgradablityNodes
        "
      >
        <div class="form-button__wrapper">
          <button class="btn"
                  :disabled="isBlocking || upgraded"
                  data-e2e="offline-upgrade-submit"
                  @click="upgrade()">
            {{ $t('trans0225') }}
          </button>
        </div>
      </div>
    </div>
    <upgradeProcessDialog :firmware="firmwareObservation"
                          offline
                          :target-node="upgradeTarget"
                          :visible.sync="operationVisible" />
  </div>
</template>
<script>
import { UploadStatus } from 'base/util/constant';
import { getFileExtendName } from 'base/util/util';
import { Products, getNodeImage } from 'base/mixins/router-model';
import upgradeMixin from 'base/mixins/upgrade';
import upgradeProcessDialog from './components/progress.vue';

const usesBoundUpload = typeof MERCKU_UNIFIED_WEB !== 'undefined';

export default {
  mixins: [Products, getNodeImage, upgradeMixin],
  components: { upgradeProcessDialog },
  data() {
    return {
      files: [],
      accept: (process.env.CUSTOMER_CONFIG || {}).accept || '.ma',
      localNodes: [],
      UploadStatus,
      uploadStatus: UploadStatus.ready,
      checkingFirmware: false,
      cancelToken: null,
      firmwareToken: null,
      uploadAttempt: 0,
      packageInfo: {},
      fwInfo: {},
      firmwareObservation: null,
      operationVisible: false,
      upgradeTarget: null,
      submittingUpgrade: false,
      upgraded: false
    };
  },
  beforeRouteLeave(to, from, next) {
    if (this.isBlocking) {
      if (to.path.includes('/login') || to.path === '/unconnect') next();
      else next(false);
      return;
    }
    if (
      this.uploadStatus === UploadStatus.success &&
      !this.upgraded &&
      !to.path.includes('/login')
    ) {
      this.$dialog.confirm({
        okText: this.$t('trans0024'),
        cancelText: this.$t('trans0025'),
        message: this.$t('trans0230'),
        callback: {
          ok: () => {
            next();
          },
          cancel: () => {
            next(false);
          }
        }
      });
    } else {
      next();
    }
  },
  beforeDestroy() {
    this.uploadAttempt += 1;
    if (this.isBlocking) this.$loading.close();
  },
  computed: {
    isBlocking() {
      return this.checkingFirmware || (usesBoundUpload && this.submittingUpgrade);
    },
    hasUpgradablityNodes() {
      return this.localNodes.length > 0;
    },
    productName() {
      const product = this.Products[this.fwInfo.model.id];
      if (product) {
        return product.name;
      }
      return '';
    },
    modelName() {
      const product = this.Products[this.fwInfo.model.id];
      if (product) {
        return product.shortName;
      }
      return '';
    },
    localNodesOrdered() {
      return this.localNodes.sort((a, b) => {
        if (a.isGW) {
          return -1;
        }
        if (b.isGW) {
          return 1;
        }
        return 0;
      });
    }
  },
  watch: {
    isBlocking(blocking) {
      if (blocking) {
        const key = usesBoundUpload && this.submittingUpgrade ? 'operation.firmware-preparing' : 'trans0141';
        this.$loading.open({ title: this.$t(key) });
      } else {
        this.$loading.close();
      }
    }
  },
  methods: {
    transWebsite(text) {
      const branding = this.$store.getters.branding || {};
      const website = branding.website || {};
      const customerConfig = process.env.CUSTOMER_CONFIG || {};
      return this.$t(text).replace(
        '%s',
        (customerConfig.website || {}).url || website.url || ''
      );
    },
    check(node) {
      if (this.isBlocking) return;
      node.checked = !node.checked;
    },
    onChange() {
      const { uploader } = this.$refs;
      this.uploadStatus = uploader.status;
    },
    beforeUpload(files) {
      const file = files[0];
      const { uploader } = this.$refs;
      const entendName = getFileExtendName(file);
      const reg = new RegExp(`^${this.accept.slice(1)}$`, 'i');
      if (!reg.test(entendName)) {
        uploader.err = this.$t('trans0271').replace(
          '%s',
          this.accept
        );
        return false;
      }
      if (file.size === 0) {
        uploader.err = this.$t('trans0341');
        return false;
      }
      return true;
    },
    onCancel() {
      if (this.isBlocking) return;
      this.uploadAttempt += 1;
      if (this.cancelToken) this.cancelToken.cancel('cancel');
      if (this.firmwareToken) {
        this.$http.cancelFirmwareUpload({ token: this.firmwareToken }).catch(() => {});
        this.firmwareToken = null;
      }
      this.localNodes = [];
      // 增加点击删除已上传的固件后，同时将可升级信息进行隐藏
      const { uploader } = this.$refs;
      this.uploadStatus = uploader.status;
    },
    upload(files) {
      if (this.isBlocking || this.uploadStatus === UploadStatus.uploading) return;
      const attempt = ++this.uploadAttempt;
      this.upgraded = false;
      this.cancelToken = null;
      this.firmwareToken = null;
      this.localNodes = [];
      const formData = new FormData();
      formData.append('file', files[0]);
      const { uploader } = this.$refs;
      this.uploadStatus = UploadStatus.uploading;
      uploader.status = UploadStatus.uploading;
      return this.$http
        .uploadFirmware(formData, (progressEvent, token) => {
          if (attempt !== this.uploadAttempt) return;
          this.cancelToken = token;
          const { loaded, total, lengthComputable } = progressEvent;
          if (lengthComputable) {
            uploader.percentage = Math.floor((loaded / total) * 100);
            if (loaded >= total) {
              this.checkingFirmware = true;
            }
          }
        })
        .then(res => {
          const { token } = res.data.result;
          if (attempt !== this.uploadAttempt) {
            if (usesBoundUpload && token) this.$http.cancelFirmwareUpload({ token }).catch(() => {});
            return;
          }
          if (usesBoundUpload && !token) throw new Error('Missing firmware upload token');
          this.checkingFirmware = true;
          this.firmwareToken = usesBoundUpload ? token : null;
          const identity = usesBoundUpload
            ? this.$http.getRouter(undefined, { isReconnect: true, hideToast: true }).catch(() => null)
            : Promise.resolve(null);
          return Promise.all([this.$http.getMeshNode(), identity]).then(([res1, router]) => {
            if (attempt !== this.uploadAttempt) return;
            const gw = router?.data.result?.sn ? router.data.result : res1.data.result.find(node => node.is_gw);
            let { nodes } = res.data.result;
            nodes = nodes
              .map(node => ({
                ...node,
                isGW: node.sn === (gw && gw.sn),
                checked: false
              }))
              .sort((a, b) => (b.isGW ? 1 : -1)); // 将 isGW 为真的元素排在前面
            console.log(nodes);
            this.localNodes = nodes;
            this.fwInfo = res.data.result.fw_info;
            this.packageInfo = {
              product: this.productName,
              version: this.fwInfo.version,
              model: this.modelName
            };
            console.log(this.packageInfo);
            uploader.status = UploadStatus.success;
            this.uploadStatus = UploadStatus.success;
          });
        })
        .catch(err => {
          if (attempt !== this.uploadAttempt) return;
          uploader.status = UploadStatus.fail;
          this.uploadStatus = UploadStatus.fail;
          if (err.response && err.response.data && err.response.data.error) {
            uploader.err = this.$t(err.response.data.error.code);
          }
        })
        .finally(() => {
          if (attempt === this.uploadAttempt) this.checkingFirmware = false;
        });
    },
    upgrade() {
      if (this.submittingUpgrade || this.operationVisible || this.upgraded) return;
      const selected = this.localNodes.filter(n => n.checked);
      const nodeIds = selected.map(n => n.sn);
      const token = this.firmwareToken;
      if (!nodeIds.length || (usesBoundUpload && !token)) {
        this.$toast(this.$t('trans0381'));
        return;
      }
      this.$dialog.confirm({
        okText: this.$t('trans0225'),
        cancelText: this.$t('trans0025'),
        message: this.$t('trans0213'),
        callback: {
          ok: () => {
            if (this.submittingUpgrade || this.operationVisible || this.upgraded) return;
            this.submittingUpgrade = true;
            const showProgress = () => {
              this.upgraded = true;
              this.$upgrade({
                ontimeout: () => {
                  this.$router.push({ path: '/unconnect' });
                },
                timeout: 180,
                progressVisible: true
              });
            };
            if (usesBoundUpload) {
              this.submitObservedUpgrade({ node_ids: nodeIds, local: true, token },
                selected.some(node => node.isGW), firmware => {
                  if (!firmware) { showProgress(); return; }
                  this.upgraded = true;
                  this.upgradeTarget = selected[0];
                  this.firmwareObservation = firmware;
                  this.operationVisible = true;
                }).finally(() => { this.submittingUpgrade = false; });
            } else {
              this.$http.upgradeMeshNode({ node_ids: nodeIds, local: true })
                .catch(() => {}).finally(() => { this.submittingUpgrade = false; });
              showProgress();
            }
          }
        }
      });
    }
  }
};
</script>
<style lang="scss" scoped>
.form {
  width: 100%;
}
.description {
  p {
    margin: 0;
    font-size: 14px;
    color: var(--text_default-color);
    margin-bottom: 10px;
    &:last-child {
      margin-bottom: 20px;
    }
  }
  h4 {
    display: flex;
    align-items: center;
    font-weight: normal;
    margin: 0;
    margin-bottom: 20px;
  }
}
.description-wrapper {
  border-top: 1px solid var(--hr-color);
  margin-top: 50px;
  text-align: center;
  padding-top: 35px;
  color: var(--text_default-color);
  font-size: 14px;
  :first-child {
    display: flex;
    justify-content: center;
    align-items: center;
    img {
      width: 24px;
      margin-right: 10px;
    }
  }
}
.nodes-wrapper {
  text-align: center;
  display: flex;
  justify-content: space-between;
  flex-direction: column;
  .retitle {
    padding: 20px 0;
    text-align: left;
    .retitle__btn-wrap {
      margin-top: 20px;
    }
  }
  .nodes-info {
    display: flex;
    width: 100%;
    overflow: hidden;
    flex-wrap: wrap;
    .node {
      width: 360px;
      height: 136px;
      border: 1px solid var(--tag_node_border-color);
      border-radius: 5px;
      margin-right: 20px;
      margin-bottom: 30px;
      position: relative;
      .message {
        display: flex;
        align-items: flex-start;
        padding: 0 20px;
        height: 100%;
        align-items: center;
        cursor: pointer;
        position: relative;
        align-items: center;
        .checkbox-container {
          flex-shrink: 0;
        }
        .img-container,
        .info-container {
          display: flex;
          align-items: center;
          align-content: center;
          height: 100%;
        }
        .img-container {
          margin: 0 5px;
          img {
            width: 120px;
          }
        }
        .info-container {
          flex-direction: column;
          align-items: flex-start;
          align-content: flex-start;
          justify-content: center;
          flex: 1;
          overflow: hidden;
          .node-name {
            display: flex;
            align-items: center;
            padding-top: 0px;
            font-size: 14px;
            font-weight: bold;
            word-break: break-all;
            width: 100%;
            height: 42px;
            > p {
              padding: 0;
              margin: 0;
              text-align: left;
              width: 100%;
              height: fit-content;
              overflow: hidden;
              text-overflow: ellipsis;
              word-break: break-all;
              display: -webkit-box;
              -webkit-line-clamp: 2;
              -webkit-box-orient: vertical;
            }
          }
          .node-sn {
            padding: 0;
            margin: 0;
            text-align: left;
            font-size: 12px;
            padding-top: 5px;
            line-height: 1;
            white-space: nowrap;
          }
          .node-version {
            padding: 0;
            margin: 0;
            text-align: left;
            line-height: 1;
            font-size: 10px;
            padding-top: 10px;
            position: relative;
            span {
              display: inline-block;
            }
          }
        }
      }
      .badges {
        padding-top: 12px;
        display: flex;
        .mk-tag {
          &.gateway,
          &.AP {
            color: var(--tag_green_text-color);
            font-weight: 600;
            background: var(--tag_green-bgc);
          }
        }
      }
    }
  }
  .btn-info {
    margin-top: 0;
    padding-top: 25px;
    border-top: 1px solid var(--hr-color);
    text-align: left;
    .btn {
      width: 500px;
    }
  }
}

@media screen and (max-width: 768px) {
  .page {
    width: 100vw;
  }
  .nodes-wrapper {
    .retitle {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      border-radius: 0;
      word-break: keep-all;
      flex-direction: column;
      .retitle__btn-wrap {
        margin-top: 20px;
      }
      &.retitle--fixed {
        display: block;
        position: fixed;
        top: 65px;
        left: 0;
        right: 0;
        background: var(--dashboard_icon-bgc);
        border-bottom-left-radius: 20px;
        border-bottom-right-radius: 20px;
        box-shadow: var(--offline-boxshadow);
        z-index: 999;
        padding: 20px;
        .retitle__btn {
          margin: 0;
        }
      }
    }
    .nodes-info {
      .node {
        width: 100%;
        max-width: calc(100vw - 40px);
        margin-right: 0;
      }
    }
  }
  .description-wrapper {
    margin-top: 30px;
    padding-top: 15px;
    :first-child {
      img {
        width: 18px;
      }
    }
  }
}
@media screen and (max-width: 374px) {
  .nodes-wrapper {
    .nodes-info {
      .node {
        .message {
          padding: 0 10px;
          .img-container {
            img {
              width: 60px;
            }
          }
        }
      }
    }
  }
}
</style>
