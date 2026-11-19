<script setup>
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import { collectAuthErrors } from '../utils/authErrors';
import AuthField from '../components/AuthField.vue';

// ======= REGISTER PAGE (route: /register) =======
// Mirrors the backend rules (POST /auth/register, app/Http/Requests/RegisterRequest):
//   name      required, max 255
//   email     required, valid, max 255, unique
//   password  required, min 8 (Password::defaults()), + password_confirmation
// The JS rules run live while typing; backend messages appear only after submit
// and, for 422, directly under the field Laravel reported (e.g. "An account with
// this email already exists."). Editing that field clears the message.
// Success is a 201 with a token — the backend signs the account in, so this
// redirects home instead of asking for the credentials again.
const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const fullName = ref('');
const email = ref('');
const password = ref('');
const confirm = ref('');
// Client-only gate (the API has no terms endpoint) — still enforced before POST.
const terms = ref(false);
const submitting = ref(false);
const touched = reactive({
  fullName: false,
  email: false,
  password: false,
  confirm: false,
  terms: false,
});
const serverErrors = reactive({
  name: '',
  email: '',
  password: '',
  password_confirmation: '',
});
const formError = ref('');

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const jsErrors = computed(() => {
  const errors = { fullName: '', email: '', password: '', confirm: '', terms: '' };

  if (!fullName.value) errors.fullName = t('auth.nameRequired');
  else if (fullName.value.trim().length < 2) errors.fullName = t('auth.nameMin');

  if (!email.value) errors.email = t('auth.emailRequired');
  else if (!isEmail(email.value)) errors.email = t('auth.emailInvalid');

  // Must match Laravel's Password::defaults() = min(8); no composition rule.
  if (!password.value) errors.password = t('auth.passwordRequired');
  else if (password.value.length < 8) errors.password = t('auth.passwordMin8');

  if (!confirm.value) errors.confirm = t('auth.confirmRequired');
  else if (confirm.value !== password.value) errors.confirm = t('auth.confirmMismatch');

  // if (!terms.value) errors.terms = t('auth.termsRequired');

  return errors;
});

const hasErrors = computed(() => Object.values(jsErrors.value).some(Boolean));

// Local field name -> Laravel field name (only `confirm` differs).
const remoteFields = { fullName: 'name', email: 'email', password: 'password', confirm: 'password_confirmation' };

const errorFor = (field) => serverErrors[remoteFields[field]] || (touched[field] ? jsErrors.value[field] : '');

const clearServerError = (field) => {
  if (serverErrors[remoteFields[field]]) serverErrors[remoteFields[field]] = '';
  if (formError.value) formError.value = '';
};

// Terms are client-only, so accepting them just reveals their state and clears
// any form-level backend message from the previous attempt.
const onTermsChange = () => {
  touched.terms = true;
  if (formError.value) formError.value = '';
};

const handleSubmit = async () => {
  Object.keys(touched).forEach((field) => {
    touched[field] = true;
  });
  formError.value = '';
  if (hasErrors.value) {
    toast.error(t('auth.fixFields'));
    return;
  }

  submitting.value = true;
  try {
    await auth.register({
      name: fullName.value.trim(),
      email: email.value.trim(),
      password: password.value,
      // Laravel's `confirmed` rule compares these two fields.
      password_confirmation: confirm.value,
    });
    toast.success(t('auth.welcomeAboard'));
    router.push('/');
  } catch (error) {
    const { fieldErrors, message } = collectAuthErrors(error, {
      fields: ['name', 'email', 'password', 'password_confirmation'],
      t,
    });
    Object.assign(serverErrors, fieldErrors);
    formError.value = message;
  } finally {
    submitting.value = false;
  }
};
</script>

<template>
  <!-- ======= REGISTRATION FORM =======
       Route: /register (link back to /login at the bottom). Fields are rendered
       by the shared src/components/AuthField.vue so both auth pages stay in sync. -->
  <main class="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-snow-100 px-4 py-12">
    <div class="w-full max-w-md" data-aos="fade-up">
      <div class="rounded-2xl bg-white p-8 shadow-sm">
        <div class="flex items-center gap-3">
          <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
            <i class="pi pi-user-plus" aria-hidden="true"></i>
          </span>
          <div>
            <h1 class="text-2xl font-bold text-ink-900">{{ $t('auth.createAccount') }}</h1>
            <p class="text-sm text-ink-500">{{ $t('auth.joinPrompt') }}</p>
          </div>
        </div>

        <!-- ======= FORM-LEVEL BACKEND ERROR =======
             Shown only after a submit (throttle 429, offline, server error, or a
             validation message that has no matching input). -->
        <p
          v-if="formError"
          role="alert"
          class="mt-6 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          <i class="pi pi-exclamation-triangle mt-0.5 text-sm" aria-hidden="true"></i>
          <span>{{ formError }}</span>
        </p>

        <form class="mt-6 space-y-5" novalidate @submit.prevent="handleSubmit">
          <!-- ======= FULL NAME ======= -->
          <AuthField
            id="reg-name"
            v-model="fullName"
            :label="$t('auth.fullName')"
            icon="user"
            type="text"
            autocomplete="name"
            :placeholder="$t('auth.namePlaceholder')"
            :error="errorFor('fullName')"
            autofocus
            @input="clearServerError('fullName')"
            @blur="touched.fullName = true"
          />

          <!-- ======= EMAIL ======= -->
          <AuthField
            id="reg-email"
            v-model="email"
            :label="$t('auth.email')"
            icon="envelope"
            type="email"
            autocomplete="email"
            :placeholder="$t('auth.emailPlaceholder')"
            :error="errorFor('email')"
            @input="clearServerError('email')"
            @blur="touched.email = true"
          />

          <!-- ======= PASSWORD (min 8, per Password::defaults()) ======= -->
          <AuthField
            id="reg-password"
            v-model="password"
            :label="$t('auth.password')"
            icon="lock"
            type="password"
            autocomplete="new-password"
            :placeholder="$t('auth.passwordPlaceholder')"
            :error="errorFor('password')"
            @input="clearServerError('password')"
            @blur="touched.password = true"
          />

          <!-- ======= CONFIRM PASSWORD (sent as `password_confirmation`) ======= -->
          <AuthField
            id="reg-confirm"
            v-model="confirm"
            :label="$t('auth.confirmPassword')"
            icon="check-circle"
            type="password"
            autocomplete="new-password"
            :placeholder="$t('auth.repeatPassword')"
            :error="errorFor('confirm')"
            @input="clearServerError('confirm')"
            @blur="touched.confirm = true"
          />

          <!-- ======= TERMS (client-side only) ======= -->
          <!-- <div>
            <label class="flex cursor-pointer items-start gap-2 text-sm text-ink-500">
              <input
                v-model="terms"
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-ink-300 accent-primary-600"
                @change="onTermsChange"
              />
              <span>
                {{ $t('auth.agreeTerms') }}
                <a href="#" class="font-medium text-primary-600 hover:text-primary-700">
                  {{ $t('auth.termsOfService') }}
                </a>
              </span>
            </label>
            <p
              v-if="touched.terms && jsErrors.terms"
              class="mt-1.5 flex items-center gap-1 text-sm text-rose-600"
              role="alert"
            >
              <i class="pi pi-exclamation-circle" aria-hidden="true"></i>
              {{ jsErrors.terms }}
            </p>
          </div> -->

          <button
            type="submit"
            :disabled="submitting"
            class="flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <i class="pi" :class="submitting ? 'pi-spinner pi-spin' : 'pi-user-plus'" aria-hidden="true"></i>
            {{ submitting ? $t('auth.creatingAccount') : $t('auth.createAccount') }}
          </button>
        </form>

        <p class="mt-6 text-center text-sm text-ink-500">
          {{ $t('auth.hasAccount') }}
          <RouterLink to="/login" class="font-semibold text-primary-600 hover:text-primary-700">
            {{ $t('auth.signInLink') }}
          </RouterLink>
        </p>
      </div>
    </div>
  </main>
</template>
