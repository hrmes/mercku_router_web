<template>
  <div class="page" data-e2e="ssh-page">
    <div v-if="$store.state.isMobile" class="page-header">{{ $t('ssh.title') }}</div>
    <div v-if="$store.state.sshRoot" class="page-content">
      <div class="page-content__main">
        <div class="card" data-e2e="ssh-service-card">
          <div v-if="!$store.state.isMobile" class="form-header">
            <span class="form-header__title">{{ $t('ssh.title') }}</span>
          </div>
          <section class="form-item" :aria-label="$t('ssh.service')">
            <m-switch v-if="typeof visibleEnabled === 'boolean'"
                      data-e2e="ssh-switch" :label="$t('ssh.service')"
                      :disabled="locked" :value="visibleEnabled" @change="stageEnabled" />
            <strong v-else>{{ $t('ssh.service') }}: {{ $t(service.supported === false ? 'ssh.unsupported' : 'ssh.unknown') }}</strong>
            <p>{{ $t('ssh.listener') }}: {{ $t(listenerStatus) }}</p>
            <p v-if="visibleEnabled === false" class="des-tips"
               data-e2e="ssh-disable-warning">{{ $t('ssh.warning') }}</p>
          </section>

          <section class="form-item" aria-labelledby="ssh-keys-heading" data-e2e="ssh-key-list">
            <div class="form-header">
              <span id="ssh-keys-heading" class="form-header__title">{{ $t('ssh.keys') }}</span>
            </div>
            <p class="des-tips">{{ $t('ssh.expiryNote') }}</p>
            <p class="des-tips">{{ $t('ssh.public') }}</p>
            <p v-if="incomplete" role="alert">{{ $t('ssh.incomplete') }}</p>
            <p v-else-if="!busy && !visibleKeys.length">{{ $t('ssh.empty') }}</p>
            <m-form ref="keyForm" class="table" role="table" aria-labelledby="ssh-keys-heading"
                    :model="keyForm" :rules="keyRules">
              <div v-if="!$store.state.isMobile" role="row" class="table-header">
                <span role="columnheader">{{ $t('ssh.name') }}</span>
                <span role="columnheader">{{ $t('ssh.keyColumn') }}</span>
                <span role="columnheader">{{ $t('ssh.expiry') }}</span>
                <span role="columnheader">{{ $t('ssh.action') }}</span>
              </div>
              <div class="table-body" role="rowgroup">
                <div v-for="(key, index) in visibleKeys" :key="key.local ? 'local:' + key.local.public_key : key.fingerprint + ':' + index"
                     class="table-row" role="row" data-e2e="ssh-key">
                  <div role="cell">
                    <label v-if="$store.state.isMobile" class="m-title with-colon">{{ $t('ssh.name') }}:</label>
                    {{ key.name || '—' }}
                  </div>
                  <div role="cell">
                    <label v-if="$store.state.isMobile" class="m-title with-colon">{{ $t('ssh.keyColumn') }}:</label>
                    <div>{{ key.type }}</div>
                    <code v-if="key.fingerprint" dir="ltr">{{ key.fingerprint }}</code>
                  </div>
                  <div role="cell">
                    <label v-if="$store.state.isMobile" class="m-title with-colon">{{ $t('ssh.expiry') }}:</label>
                    {{ keyStatus(key) }}
                  </div>
                  <div role="cell">
                    <button v-if="key.local || key.managed === true" type="button" class="btn btn-small"
                            :disabled="locked" data-e2e="ssh-delete"
                            @click="stageRemoval(key)">{{ $t('ssh.remove') }}</button>
                  </div>
                </div>
                <div v-if="!needsReadback" class="table-row ssh-input-row" role="row" data-e2e="ssh-new-row">
                  <m-form-item ref="nameField" prop="name" role="cell" :error-msg-is-static="true">
                    <m-input data-e2e="ssh-name" v-model="keyForm.name" :aria-label="$t('ssh.name')"
                             :label="$store.state.isMobile ? $t('ssh.name') : ''" :disabled="locked" />
                  </m-form-item>
                  <m-form-item ref="publicKeyField" prop="publicKey" role="cell" :error-msg-is-static="true">
                    <m-input data-e2e="ssh-public" v-model="keyForm.publicKey" :aria-label="$t('ssh.keyColumn')"
                             :label="$store.state.isMobile ? $t('ssh.keyColumn') : ''"
                             placeholder="ssh-rsa … / ecdsa-sha2-nistp256 …" dir="ltr" spellcheck="false"
                             :disabled="locked" @paste.native="checkPaste" />
                  </m-form-item>
                  <m-form-item ref="durationField" prop="duration" role="cell" :error-msg-is-static="true">
                    <m-select data-e2e="ssh-duration" v-model="keyForm.duration" :aria-label="$t('ssh.duration')"
                              :label="$store.state.isMobile ? $t('ssh.duration') : ''"
                              :disabled="locked" :options="durationOptions" @change="$refs.durationField.validate()" />
                  </m-form-item>
                  <div role="cell">
                    <button type="button" class="btn btn-small" data-e2e="ssh-add"
                            :disabled="locked || !adding" @click="stageAdd">{{ $t('ssh.add') }}</button>
                  </div>
                </div>
              </div>
            </m-form>
          </section>
          <p v-if="statusMessage" role="status" data-e2e="ssh-operation-status">{{ $t(statusMessage) }}</p>
          <div class="form-button__wrapper">
            <button type="button" class="btn btn-primary" data-e2e="ssh-submit"
                    :disabled="!canSubmit" @click="submit">
              {{ $t(canRecheck ? 'operation.check' : 'trans0081') }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { sshUpdateBody } from '../../app/http';
import { errorMessageKey } from '../../app/http/error-message';
import { bytes, durations, fieldErrors, keyIdentity, normalizedBytes, publicKeyProblem, validName } from './ssh-key-fields';

const initialKeyForm = () => ({ name: '', publicKey: '', duration: 86400 });
const readOptions = { hideToast: true, isReconnect: true };

export default {
  name: 'SshSettings',
  data() {
    return {
      service: {}, keys: [], now: null, incomplete: false,
      keyForm: initialKeyForm(), draftAdds: [], draftEnabled: null, draftDeletes: [],
      busy: false, outcomeUnknown: false, needsReadback: false, partialFailure: '', pending: '', target: null,
    };
  },
  computed: {
    locked() {
      return this.busy || this.outcomeUnknown || this.needsReadback || this.partialFailure === 'unread' || !this.$store.state.sshRoot;
    },
    visibleEnabled() {
      if (this.outcomeUnknown || this.partialFailure === 'unread' || this.draftEnabled === null) {
        return this.service.enabled;
      }
      return this.draftEnabled;
    },
    canRecheck() {
      return this.partialFailure === 'unread' || this.needsReadback || this.outcomeUnknown && !!this.pending;
    },
    canSubmit() {
      if (this.busy || !this.$store.state.sshRoot) return false;
      return this.canRecheck || !this.locked && this.hasDraft;
    },
    statusMessage() {
      if (this.partialFailure) return this.partialFailure === 'unread' ? 'ssh.partialUnknown' : 'ssh.partialReadback';
      return this.outcomeUnknown ? 'operation.outcome-unknown' : '';
    },
    adding() {
      return this.keyForm.name !== '' || this.keyForm.publicKey !== '' || this.keyForm.duration !== initialKeyForm().duration;
    },
    visibleKeys() {
      // An unresolved write shows actual readback, not hidden or fabricated server rows.
      if (this.outcomeUnknown || this.needsReadback || this.partialFailure === 'unread') return this.keys;
      const visible = this.keys.filter(key => key.managed !== true || !this.draftDeletes.includes(key.fingerprint));
      return visible.concat(this.draftAdds.map(local => ({
        local, name: local.name, type: local.public_key.trim().split(/[ \t]/, 1)[0],
      })));
    },
    hasDraft() { return this.adding || !!this.draftAdds.length || this.draftEnabled !== null || !!this.draftDeletes.length; },
    keyProblem() {
      const { publicKey, name, duration } = this.keyForm;
      return this.adding ? publicKeyProblem(publicKey, name, duration, this.now) : '';
    },
    keyRules() {
      const rule = (check, message) => ({ rule: check, message: this.$t(message) });
      return {
        name: [rule(value => !this.adding || validName(value), 'ssh.nameRule')],
        publicKey: [
          rule(() => this.keyProblem !== 'ssh.keyLength', 'ssh.keyLength'),
          rule(() => this.keyProblem !== 'ssh.keyBody', 'ssh.keyBody'),
          rule(() => this.keyProblem !== 'ssh.keyRule', 'ssh.keyRule')
        ],
        duration: [rule(value => durations.includes(value), 'ssh.durationRule')],
      };
    },
    durationOptions() {
      return durations.map(value => ({
        value, text: this.$t('ssh.d' + value)
      }));
    },
    listenerStatus() {
      if (typeof this.service.running !== 'boolean') return 'ssh.unknown';
      return this.service.running ? 'ssh.listening' : 'ssh.stopped';
    },
  },
  mounted() { this.load(); },
  methods: {
    keyStatus(key) {
      if (key.local) return this.$t('ssh.d' + key.local.duration);
      if (key.managed === false) return this.$t('ssh.external');
      if (key.managed !== true || !Number.isSafeInteger(key.expires_at)) return this.$t('ssh.unmanaged');
      if (key.expires_at === 0) return this.$t('ssh.d0');
      const expiry = new Date(key.expires_at * 1000);
      const date = Number.isNaN(expiry.getTime()) ? String(key.expires_at)
        : expiry.toLocaleString(this.$i18n.locale);
      if (!Number.isSafeInteger(this.now)) return date + ' · ' + this.$t('ssh.clockUnknown');
      return this.now >= key.expires_at ? date + ' · ' + this.$t('ssh.pending') : date;
    },
    async readState() {
      // Distinguish missing facts from disabled, stopped and empty.
      const { service, list } = await this.$http.getSsh({}, readOptions)
        .then(r => r.data.result || {}).catch(() => ({}));
      this.service = service || {};
      this.keys = list && Array.isArray(list.keys) ? list.keys : [];
      this.incomplete = !list || !Array.isArray(list.keys) || !!list.incomplete;
      this.now = list && list.now;
    },
    confirmed() {
      const target = this.target;
      const serviceMatches = !('enabled' in target) ||
        this.service.enabled === target.enabled && this.service.running === target.enabled;
      const deletionsMatch = !target.remove || !this.incomplete &&
        !this.keys.some(key => key.managed === true && target.remove.includes(key.fingerprint));
      // The completed receipt confirms an add. Names do not identify public keys.
      return serviceMatches && deletionsMatch;
    },
    async readFailedUpdate() {
      await this.readState();
      const serviceKnown = this.service.supported === false ||
        typeof this.service.enabled === 'boolean' && typeof this.service.running === 'boolean';
      if (!serviceKnown || this.incomplete) return;
      // A failed update can already have changed the native file. Start edits
      // from verified facts, never from the previous intent.
      this.clearKeyDraft();
      this.draftEnabled = null;
      this.draftDeletes = [];
      this.partialFailure = 'read';
    },
    async load() {
      if (this.busy) return;
      this.busy = true;
      this.$loading.open();
      try {
        if (this.partialFailure === 'unread') await this.readFailedUpdate();
        else await this.readState();
      } finally {
        this.$loading.close();
        this.busy = false;
      }
    },
    stageEnabled(enabled) {
      if (!this.locked) this.draftEnabled = enabled === this.service.enabled ? null : enabled;
    },
    stageRemoval(key) {
      if (this.locked) return;
      if (key.local) this.draftAdds = this.draftAdds.filter(draft => draft !== key.local);
      else if (key.managed === true && !this.draftDeletes.includes(key.fingerprint)) {
        this.draftDeletes = this.draftDeletes.concat(key.fingerprint);
      }
    },
    validatedKey() {
      if (!this.$refs.keyForm.validate()) return null;
      const { name, publicKey, duration } = this.keyForm;
      if (this.draftAdds.some(key => keyIdentity(key.public_key) === keyIdentity(publicKey))) {
        this.fieldError('publicKeyField', 'ssh.duplicate');
        return null;
      }
      return { name: name.trim(), public_key: publicKey, duration };
    },
    stageAdd() {
      if (this.locked || !this.adding) return;
      const key = this.validatedKey();
      if (!key) return;
      this.draftAdds.push(key);
      this.keyForm = initialKeyForm();
    },
    clearKeyDraft() {
      this.keyForm = initialKeyForm();
      this.draftAdds = [];
    },
    submit() {
      if (!this.canSubmit) return;
      if (this.partialFailure === 'unread') {
        this.load();
        return;
      }
      if (this.outcomeUnknown || this.needsReadback) {
        const request = this.pending ? () => this.$http.waitForOperation(this.pending) : null;
        this.save(request);
        return;
      }
      // Preserve direct Save for a valid, filled input; partial entries block the whole save.
      const tail = this.adding ? this.validatedKey() : null;
      if (this.adding && !tail) return;
      const add = tail ? [...this.draftAdds, tail] : this.draftAdds;
      const input = {};
      const target = {};
      if (this.draftEnabled !== null) target.enabled = input.enabled = this.draftEnabled;
      if (this.draftDeletes.length) target.remove = input.remove = [...this.draftDeletes];
      if (add.length) {
        input.add = add;
        target.add = true;
      }
      if (add.length > 32) {
        this.$toast(this.$t('ssh.keyLimit'));
        return;
      }
      if (bytes(JSON.stringify(sshUpdateBody(input))) > 32768 || normalizedBytes(input) > 12288) {
        this.$toast(this.$t('ssh.batchTooLarge'));
        return;
      }
      const apply = () => {
        if (this.locked) return;
        if (tail) {
          this.draftAdds = add;
          this.keyForm = initialKeyForm();
        }
        this.save(() => this.$http.updateSsh(input, readOptions), target);
      };
      if (input.enabled !== false) apply();
      else this.$dialog.confirm({
        message: this.$t('ssh.warning'),
        okText: this.$t('trans0024'), cancelText: this.$t('trans0025'),
        callback: { ok: apply },
      });
    },
    fieldError(field, message) {
      const item = this.$refs[field];
      if (item) item.extraValidate(() => false, this.$t(message));
    },
    checkPaste(event) {
      // An HTML text input otherwise strips line breaks before the form sees them.
      const text = event.clipboardData && event.clipboardData.getData('text');
      if (!text) return;
      const problem = publicKeyProblem(text);
      if (problem !== 'ssh.keyLength' && !/[\r\n]/.test(text.replace(/\r?\n$/, '')) &&
          !/-----BEGIN .*PRIVATE KEY-----/.test(text)) return;
      event.preventDefault();
      this.keyForm.publicKey = '';
      this.$nextTick(() => this.fieldError('publicKeyField', problem || 'ssh.keyRule'));
    },
    async save(request, target) {
      if (this.busy || !this.$store.state.sshRoot || (target && this.locked)) return;
      const wasAcknowledged = this.needsReadback && !this.outcomeUnknown;
      if (target) this.target = target;
      this.busy = true;
      this.outcomeUnknown = false;
      this.partialFailure = '';
      try {
        if (request) await request();
        this.pending = '';
        this.needsReadback = true;
        await this.readState();
        if (this.confirmed()) {
          if (!wasAcknowledged) this.$toast(this.$t('operation.completed'), 2000, 'success');
          // The receipt confirms publication; a complete GET supplies the ordinary rows.
          if (this.target.add && this.incomplete) return;
          if (this.target.add) this.clearKeyDraft();
          this.draftEnabled = null;
          this.draftDeletes = [];
          this.needsReadback = false;
        } else {
          this.outcomeUnknown = true;
        }
      } catch (error) {
        const data = (error.response && error.response.data) || error;
        const failure = data.error || {};
        const { reason } = failure;
        const field = this.target.add && fieldErrors.get(reason);
        const originalId = this.pending;
        this.pending = '';
        this.needsReadback = false;
        if (field) {
          const index = Number.isSafeInteger(failure.add_index) ? failure.add_index :
            (this.draftAdds.length === 1 ? 0 : -1);
          const key = this.draftAdds[index];
          if (key) {
            this.draftAdds = this.draftAdds.filter((_, i) => i !== index);
            this.keyForm = { name: key.name, publicKey: key.public_key, duration: key.duration };
            await this.$nextTick();
            this.fieldError(...field);
          } else {
            this.$toast(this.$t(field[1]));
          }
        } else if (Number(failure.code) === 403) {
          this.$toast(this.$t('ssh.accessDenied'));
        } else if (this.$store.state.sshRoot && reason === 'apply-failed') {
          this.partialFailure = 'unread';
          await this.readFailedUpdate();
        } else if (this.$store.state.sshRoot) {
          this.outcomeUnknown = !reason || reason === 'outcome-unknown' || reason === 'unavailable';
          this.pending = (this.outcomeUnknown && (originalId || (data.async && data.async.id))) || '';
          if (!this.outcomeUnknown) {
            const messages = new Map([
              ['unknown-identity', 'ssh.incomplete'], ['key-limit', 'ssh.keyLimit'], ['batch-too-large', 'ssh.batchTooLarge'],
            ]);
            this.$toast(this.$t(messages.get(reason) || errorMessageKey(failure)));
          } else {
            await this.readState();
          }
        }
      } finally {
        this.busy = false;
        if (!this.pending && !this.needsReadback) this.target = null;
      }
    },
  },
};
</script>

<style scoped lang="scss">
.table-header,
.table-body .table-row {
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1.4fr) minmax(0, 1fr);
  grid-template-rows: auto;

  > * { min-width: 0; overflow-wrap: anywhere; }
}
.table-body .table-row.ssh-input-row {
  align-items: start;
  .form-item {
    display: grid;
    grid-template-rows: auto minmax(32px, auto);
    margin-bottom: 0;
  }
  ::v-deep .select-container > label:empty { display: none; }
}

@media (max-width: 768px) {
  .table-body .table-row { grid-template-columns: minmax(0, 1fr); }
}
</style>
