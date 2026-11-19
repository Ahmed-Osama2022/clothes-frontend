<script setup>
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useToastStore } from '../stores/toast';
import { collectAuthErrors } from '../utils/authErrors';
import AuthField from '../components/AuthField.vue';

// ======= LOGIN PAGE (route: /login) =======
// TWO validations, on purpose:
//   1) LIVE JS rules (required + email shape) run while typing / on blur, so a
//      typo is caught before a request is made;
//   2) BACKEND messages (POST /auth/login) appear only AFTER a submit:
//        422 -> the message sits under the matching input (`.errors`),
//        401 -> "Invalid email or password." as a form alert,
//        429 -> throttled (6/min) as a form alert,
//        OFFline/5xx -> translated network/server message as a form alert.
//      Editing a field clears its backend message so the live JS rules take over.
// The API already answers in the active language (`?lang=`, src/api/auth.js).
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const toast = useToastStore();

const email = ref('');
const password = ref('');
const submitting = ref(false);
// Fields the shopper already touched -> their JS error may be shown.
const touched = reactive({ email: false, password: false });
// Messages received from the backend on the last submit (empty = none).
const serverErrors = reactive({ email: '', password: '' });
// One message for the whole form (401 / 429 / offline / server).
const formError = ref('');

const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const jsErrors = computed(() => ({
  email: !email.value ? t('auth.emailRequired') : isEmail(email.value) ? '' : t('auth.emailInvalid'),
  password: !password.value ? t('auth.passwordRequired') : '',
}));

const hasErrors = computed(() => Boolean(jsErrors.value.email || jsErrors.value.password));

// Backend message wins until the field is edited; JS rules show once touched.
const errorFor = (field) => serverErrors[field] || (touched[field] ? jsErrors.value[field] : '');

const clearServerError = (field) => {
  if (serverErrors[field]) serverErrors[field] = '';
  if (formError.value) formError.value = '';
};

const handleSubmit = async () => {
  touched.email = true;
  touched.password = true;
  formError.value = '';
  if (hasErrors.value) {
    toast.error(t('auth.fixFields'));
    return;
  }

  submitting.value = true;
  try {
    const user = await auth.login({ email: email.value.trim(), password: password.value });
    toast.success(t('auth.welcomeBackToast', { name: user?.name || '' }));
    // `redirect` is set by the axios 401 handler; otherwise go home.
    router.push(typeof route.query.redirect === 'string' ? route.query.redirect : '/');
  } catch (error) {
    const { fieldErrors, message } = collectAuthErrors(error, { fields: ['email', 'password'], t });
    serverErrors.email = fieldErrors.email;
    serverErrors.password = fieldErrors.password;
    formError.value = message;
  } finally {
    submitting.value = false;
  }
};
</script>

<template>
  <!-- ======= LOGIN FORM =======
       Routes: /login (this page) and /register. Header links come from
       src/components/Navbar.vue; the auth state lives in src/stores/auth.js. -->
  <main class="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-snow-100 px-4 py-12">
    <div class="w-full max-w-md" data-aos="fade-up">
      <div class="rounded-2xl bg-white p-8 shadow-sm">
        <div class="flex items-center gap-3">
          <span class="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-100 text-primary-600">
            <i class="pi pi-user" aria-hidden="true"></i>
          </span>
          <div>
            <h1 class="text-2xl font-bold text-ink-900">{{ $t('auth.welcomeBack') }}</h1>
            <p class="text-sm text-ink-500">{{ $t('auth.signInPrompt') }}</p>
          </div>
        </div>

        <!-- ======= FORM-LEVEL BACKEND ERROR =======
             Only filled after a submit (401 invalid credentials, 429 throttled,
             network/server). Field-level 422 messages render under the inputs. -->
        <p
          v-if="formError"
          role="alert"
          class="mt-6 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          <i class="pi pi-exclamation-triangle mt-0.5 text-sm" aria-hidden="true"></i>
          <span>{{ formError }}</span>
        </p>

        <form class="mt-6 space-y-5" novalidate @submit.prevent="handleSubmit">
          <!-- ======= EMAIL ======= -->
          <AuthField
            id="login-email"
            v-model="email"
            :label="$t('auth.email')"
            icon="envelope"
            type="email"
            autocomplete="email"
            :placeholder="$t('auth.emailPlaceholder')"
            :error="errorFor('email')"
            autofocus
            @input="clearServerError('email')"
            @blur="touched.email = true"
          />

          <!-- ======= PASSWORD ======= -->
          <AuthField
            id="login-password"
            v-model="password"
            :label="$t('auth.password')"
            icon="lock"
            type="password"
            autocomplete="current-password"
            placeholder="••••••••"
            :error="errorFor('password')"
            @input="clearServerError('password')"
            @blur="touched.password = true"
          />

          <button
            type="submit"
            :disabled="submitting"
            class="flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 py-2.5 text-sm font-semibold text-white shadow-sm transition duration-200 hover:bg-primary-700 active:scale-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <i class="pi" :class="submitting ? 'pi-spinner pi-spin' : 'pi-sign-in'" aria-hidden="true"></i>
            {{ submitting ? $t('auth.signingIn') : $t('auth.signIn') }}
          </button>
        </form>

        <p class="mt-6 text-center text-sm text-ink-500">
          {{ $t('auth.noAccount') }}
          <RouterLink to="/register" class="font-semibold text-primary-600 hover:text-primary-700">
            {{ $t('auth.createOne') }}
          </RouterLink>
        </p>
      </div>
    </div>
  </main>
</template>
