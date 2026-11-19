<script setup>
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

// ======= FORM FIELD (shared: Login, Register, Checkout) =======
// One labelled input with an optional leading icon, an optional password reveal
// toggle and a message slot. Two kinds of message reach it, and the caller
// decides which:
//   - `error` (JS validation while typing / after blur);
//   - the same `error` prop seeded from a backend 422 response after submit.
// Keeping the markup here means every form in the app stays identical.
const props = defineProps({
  id: { type: String, required: true },
  modelValue: { type: String, default: '' },
  label: { type: String, required: true },
  // PrimeIcons class without the `pi-` prefix, e.g. "envelope". Empty = no icon.
  icon: { type: String, default: '' },
  type: { type: String, default: 'text' },
  autocomplete: { type: String, default: 'off' },
  placeholder: { type: String, default: '' },
  // Empty string = valid. The caller only passes a value once it should be shown.
  error: { type: String, default: '' },
  autofocus: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'input', 'blur']);
const { t } = useI18n();

const isPassword = computed(() => props.type === 'password');
const hasIcon = computed(() => Boolean(props.icon));
const revealed = ref(false);
// Non-password inputs keep their native type (email/tel/text) for mobile keyboards.
const inputType = computed(() => (isPassword.value ? (revealed.value ? 'text' : 'password') : props.type));

// v-model through a wrapper: the parent also needs the raw event to clear a
// backend error for that field as soon as the shopper types.
const onInput = (event) => {
  emit('update:modelValue', event.target.value);
  emit('input', event);
};
</script>

<template>
  <!-- ======= FIELD =======
       The error paragraph is wired with aria-describedby/aria-invalid so screen
       readers announce backend and client messages the same way. -->
  <div>
    <label :for="id" class="mb-1.5 block text-sm font-medium text-ink-700">{{ label }}</label>
    <div class="relative">
      <i
        v-if="hasIcon"
        class="pi absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-400"
        :class="`pi-${icon}`"
        aria-hidden="true"
      ></i>
      <input
        :id="id"
        :type="inputType"
        :value="modelValue"
        :autocomplete="autocomplete"
        :placeholder="placeholder"
        :autofocus="autofocus"
        :aria-invalid="Boolean(error)"
        :aria-describedby="error ? `${id}-error` : undefined"
        class="w-full rounded-lg border bg-white py-2.5 text-sm text-ink-900 outline-none transition focus:border-primary-400"
        :class="[
          hasIcon ? 'pl-10' : 'pl-4',
          isPassword ? 'pr-11' : 'pr-4',
          error ? 'border-rose-400 focus:border-rose-400' : 'border-ink-200',
        ]"
        @input="onInput"
        @blur="emit('blur', $event)"
      />
      <button
        v-if="isPassword"
        type="button"
        :aria-label="revealed ? t('auth.hidePassword') : t('auth.showPassword')"
        class="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 transition duration-200 hover:text-ink-600 active:scale-90"
        @click="revealed = !revealed"
      >
        <i class="pi text-sm" :class="revealed ? 'pi-eye-slash' : 'pi-eye'" aria-hidden="true"></i>
      </button>
    </div>
    <p v-if="error" :id="`${id}-error`" class="mt-1.5 flex items-start gap-1 text-sm text-rose-600" role="alert">
      <i class="pi pi-exclamation-circle mt-0.5 text-sm" aria-hidden="true"></i>
      <span>{{ error }}</span>
    </p>
  </div>
</template>
