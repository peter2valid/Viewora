<template>
  <div
    class="min-h-screen bg-bg font-sans antialiased text-main selection:bg-main selection:text-bg"
  >
    <!-- Mobile Backdrop -->
    <div
      v-if="isSidebarOpen"
      class="fixed inset-0 bg-zinc-950/40 backdrop-blur-sm z-[90] lg:hidden animate-in fade-in duration-300"
      @click="isSidebarOpen = false"
    ></div>

    <!-- Sidebar -->
    <aside
      :class="[
        'fixed inset-y-0 left-0 bg-surface border-r border-border z-[100] transition-all duration-300 ease-in-out lg:translate-x-0 overflow-hidden flex flex-col',
        'dark:bg-[#09090c] dark:border-white/5',
        isSidebarCollapsed ? 'w-16' : 'w-64',
        isSidebarOpen
          ? 'translate-x-0 shadow-2xl'
          : '-translate-x-full lg:translate-x-0 shadow-none',
      ]"
    >
      <!-- Sidebar Header / Brand -->
      <div
        :class="[
          'h-16 flex items-center border-b border-border dark:border-white/10',
          isSidebarCollapsed ? 'justify-center' : 'px-3 gap-2'
        ]"
      >
        <!-- Logo — hidden when collapsed -->
        <NuxtLink
          v-if="!isSidebarCollapsed"
          to="/app"
          class="flex items-center gap-1 transition-opacity hover:opacity-80 flex-1 min-w-0"
          @click="isSidebarOpen = false"
        >
          <span v-if="!logoLoaded" class="logo-skeleton" aria-hidden="true"></span>
          <img
            ref="logoRef"
            src="/globe-icon-160.png"
            alt="Viewora"
            class="w-12 h-14 flex-shrink-0 dark:invert mt-1"
            :style="{ opacity: logoLoaded ? 1 : 0, position: logoLoaded ? 'static' : 'absolute' }"
            @load="logoLoaded = true"
          />
          <span class="text-base font-bold tracking-tight text-main dark:text-white whitespace-nowrap">Viewora</span>
        </NuxtLink>

        <!-- Desktop collapse toggle -->
        <button
          class="hidden lg:flex items-center justify-center w-8 h-8 flex-shrink-0 text-dim hover:text-main hover:bg-main/5 dark:hover:bg-white/5 rounded-lg transition-all"
          :title="isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="toggleSidebarCollapse"
        >
          <svg
            v-if="!isSidebarCollapsed"
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
            <path d="M15 9l-3 3 3 3" />
          </svg>
          <svg
            v-else
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
            <path d="M13 9l3 3-3 3" />
          </svg>
        </button>

        <!-- Mobile close button -->
        <button
          class="lg:hidden p-2 -mr-1 text-dim hover:text-main transition-colors"
          @click="isSidebarOpen = false"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <!-- Navigation Content -->
      <div class="flex-1 overflow-y-auto px-2 py-6 space-y-4">
        <nav class="space-y-2">
          <SidebarLink
            to="/app"
            icon="dashboard"
            label="Dashboard"
            :is-active="isExactRoute('/app')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/spaces"
            icon="spaces"
            label="Tours"
            :is-active="route.path.startsWith('/app/spaces')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/showcases"
            icon="showcases"
            label="Showcases"
            :is-active="route.path.startsWith('/app/showcases')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/analytics"
            icon="analytics"
            label="Insights"
            :is-active="route.path.startsWith('/app/analytics')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/leads"
            icon="leads"
            label="Leads"
            :is-active="route.path.startsWith('/app/leads')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/route-gaps"
            icon="route-gaps"
            label="Route gaps"
            :is-active="route.path.startsWith('/app/route-gaps')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/capture"
            icon="capture"
            label="Capture"
            :is-active="route.path.startsWith('/app/capture')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            v-if="selfHostEnabled"
            to="/app/self-hosting"
            icon="self-host"
            label="Self-hosting"
            :is-active="route.path.startsWith('/app/self-hosting')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            v-if="isStaff"
            to="/app/partners"
            icon="partners"
            label="Partners"
            :is-active="route.path.startsWith('/app/partners')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
        </nav>

        <div class="border-t border-border dark:border-white/5 mx-2"></div>

        <nav class="space-y-2">
          <SidebarLink
            to="/app/settings"
            icon="settings"
            label="Settings"
            :is-active="route.path.startsWith('/app/settings')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
          <SidebarLink
            to="/app/billing"
            icon="billing"
            label="Billing"
            :is-active="route.path.startsWith('/app/billing')"
            :collapsed="isSidebarCollapsed"
            @click="isSidebarOpen = false"
          />
        </nav>
      </div>

      <!-- User Profile Area -->
      <div
        class="p-3 border-t border-border dark:border-white/5 bg-surface-alt/50 dark:bg-white/5"
      >
        <!-- Expanded profile -->
        <div
          v-if="!isSidebarCollapsed"
          class="flex items-center gap-3 mb-3 px-2 py-2 bg-surface border border-border rounded-xl dark:bg-white/[0.06] dark:border-transparent"
        >
          <div
            class="w-9 h-9 rounded-full bg-surface-alt dark:bg-white/5 border border-border dark:border-white/10 flex items-center justify-center text-xs font-bold text-main dark:text-white shadow-sm flex-shrink-0"
          >
            {{ authStore.avatarInitials }}
          </div>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-bold text-main dark:text-white truncate">
              {{ user?.email?.split("@")[0] }}
            </p>
            <NuxtLink
              to="/app/billing"
              @click="isSidebarOpen = false"
              class="text-[10px] font-extrabold uppercase tracking-widest text-dim hover:text-main transition-colors cursor-pointer flex items-center gap-1 truncate"
            >
              <!-- Never "Free" by default: a plan that didn't load says so. -->
              <template v-if="planStore.plan">{{ planStore.plan.name }} Plan</template>
              <template v-else-if="planStore.error">Plan didn't load</template>
              <template v-else>Loading plan…</template>
              <svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" class="flex-shrink-0"><path d="m9 18 6-6-6-6"/></svg>
            </NuxtLink>
            <button
              v-if="planStore.error && !planStore.plan && !planStore.pending"
              type="button"
              class="mt-0.5 text-[10px] font-bold text-main dark:text-white underline underline-offset-2 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              @click="planStore.fetchSubscriptionStatus()"
            >Try again</button>
          </div>
        </div>
        <!-- Collapsed avatar -->
        <div v-else class="flex justify-center mb-3">
          <div
            class="w-8 h-8 rounded-full bg-surface-alt dark:bg-white/5 border border-border dark:border-white/10 flex items-center justify-center text-xs font-bold text-main dark:text-white shadow-sm"
            :title="user?.email?.split('@')[0]"
          >
            {{ authStore.avatarInitials }}
          </div>
        </div>

        <!-- Theme toggle -->
        <button
          @click="toggleTheme"
          :title="
            isSidebarCollapsed
              ? isDark
                ? 'Light Appearance'
                : 'Dark Appearance'
              : undefined
          "
          :class="[
            'flex items-center w-full h-9 text-xs font-semibold uppercase tracking-wide text-dim hover:text-main dark:text-zinc-400 dark:hover:text-white hover:bg-main/5 dark:hover:bg-white/5 rounded-lg transition-colors mb-1 group',
            isSidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3',
          ]"
        >
          <UiIcon
            :name="isDark ? 'sun' : 'moon'"
            :size="16"
            :stroke-width="2.5"
            :class="isDark ? 'group-hover:rotate-45' : 'group-hover:-rotate-12'"
            class="transition-transform duration-500 flex-shrink-0"
          />
          <span v-if="!isSidebarCollapsed"
            >{{ isDark ? "Light" : "Dark" }} Appearance</span
          >
        </button>

        <button
          @click="logout"
          :title="isSidebarCollapsed ? 'Sign Out' : undefined"
          :class="[
            'flex items-center w-full h-9 text-xs font-semibold uppercase tracking-wide text-danger hover:bg-danger-bg rounded-lg transition-colors group',
            isSidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3',
          ]"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="group-hover:translate-x-0.5 transition-transform flex-shrink-0"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
            <polyline points="16 17 21 12 16 7"></polyline>
            <line x1="21" y1="12" x2="9" y2="12"></line>
          </svg>
          <span v-if="!isSidebarCollapsed">Sign Out</span>
        </button>
      </div>
    </aside>

    <!-- Main Viewport -->
    <div
      :class="[
        'flex flex-col h-screen transition-all duration-300',
        isSidebarCollapsed ? 'lg:pl-16' : 'lg:pl-64',
      ]"
    >
      <!-- Topbar / Mobile Navigation -->
      <header
        class="h-16 flex items-center justify-between px-6 bg-surface border-b border-border sticky top-0 z-[80] lg:hidden"
      >
        <NuxtLink to="/app" class="flex items-center gap-2">
          <span v-if="!logoLoaded" class="logo-skeleton" aria-hidden="true"></span>
          <img
            src="/globe-icon-160.png"
            alt="Viewora"
            class="w-12 h-14 flex-shrink-0 dark:invert mt-1"
            :style="{ opacity: logoLoaded ? 1 : 0, position: logoLoaded ? 'static' : 'absolute' }"
            @load="logoLoaded = true"
          />
          <span class="text-base font-bold tracking-tight text-main"
            >Viewora</span
          >
        </NuxtLink>
        <div class="flex items-center gap-1">
          <button
            @click="toggleTheme"
            class="p-2 text-dim hover:text-main transition-colors"
          >
            <UiIcon :name="isDark ? 'sun' : 'moon'" :size="18" />
          </button>
          <button
            class="p-2 -mr-2 text-dim hover:text-main transition-colors"
            @click="isSidebarOpen = true"
          >
            <UiIcon name="list" :size="20" />
          </button>
        </div>
      </header>

      <!-- App View -->
      <main
        ref="mainScrollRef"
        class="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-10 py-8 md:py-12 w-full max-w-[1440px] mx-auto"
      >
        <slot />
      </main>
    </div>

    <OnboardingWizard :visible="showOnboarding" @done="finishOnboarding" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { navigateTo } from "#imports";
import { useAuthStore } from "~/stores/auth";
import { usePlanStore } from "~/stores/plan";
import { useSupabaseUser, useSupabaseClient, useRoute } from "#imports";

const ONBOARDING_KEY = 'viewora_onboarding_done'

const isSidebarOpen = ref(false);
const isSidebarCollapsed = ref(false);
const logoLoaded = ref(false);
const logoRef = ref<HTMLImageElement | null>(null);
const showOnboarding = ref(false)

const toggleSidebarCollapse = () => {
  isSidebarCollapsed.value = !isSidebarCollapsed.value;
  if (import.meta.client) {
    localStorage.setItem("sidebar-collapsed", String(isSidebarCollapsed.value));
  }
};
const user = useSupabaseUser();
const supabase = useSupabaseClient();
const route = useRoute();

const authStore = useAuthStore();
const planStore = usePlanStore();
const { resetSpaces } = useSpaces()
const { resetShowcases } = useShowcases()

const { isDark, toggle: toggleTheme, init: initTheme } = useTheme();

const isExactRoute = (path: string) => route.path === path;

// Staff see Partners in the sidebar. The check answers role null for everyone else.
const isStaff = ref(false)
// Self-hosting downloads: owners with a license see their tours there (NUXT_PUBLIC_SELF_HOST=1)
const selfHostEnabled = Boolean((useRuntimeConfig().public as any).selfHost)
const { apiFetch: staffFetch } = useApiFetch()
async function checkStaff() {
  if (!useRuntimeConfig().public.quoteEngine || !user.value) { isStaff.value = false; return }
  try {
    const res = await staffFetch<{ role: string | null }>('/staff/quote/me')
    isStaff.value = !!res.role
  } catch {
    isStaff.value = false
  }
}
onMounted(checkStaff)
watch(() => user.value?.sub, checkStaff)

const mainScrollRef = ref<HTMLElement | null>(null)

// Scroll main content to top on every SPA navigation
watch(() => route.path, () => {
  if (import.meta.client) mainScrollRef.value?.scrollTo({ top: 0 })
})

function finishOnboarding() {
  showOnboarding.value = false
  if (typeof window !== 'undefined') localStorage.setItem(ONBOARDING_KEY, '1')
}

// Initialize stores on mount
onMounted(async () => {
  if (logoRef.value?.complete) logoLoaded.value = true;
  initTheme();
  isSidebarCollapsed.value =
    localStorage.getItem("sidebar-collapsed") === "true";
  if (user.value && !planStore.plan && !planStore.pending) {
    authStore.setUser(user.value);
    await planStore.fetchSubscriptionStatus();
    authStore.fetchProfile().catch(() => {});
  }
  if (typeof window !== 'undefined' && !localStorage.getItem(ONBOARDING_KEY)) {
    showOnboarding.value = true
  }
});

const logout = async () => {
  authStore.$reset();
  planStore.$reset();
  resetSpaces();
  resetShowcases();
  await supabase.auth.signOut();
  await navigateTo("/");
};
</script>

<style scoped>
/* Logo skeleton shimmer */
.logo-skeleton {
  width: 3rem;
  height: 3.5rem;
  border-radius: 8px;
  background: linear-gradient(90deg, #e0e0e0 25%, #f0f0f0 50%, #e0e0e0 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite;
  flex-shrink: 0;
  display: inline-block;
}
@keyframes shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}

/* Page crossfade transition */
.page-enter-active,
.page-leave-active {
  transition: opacity 0.15s ease-in-out;
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}

/* Minimal scrollbar */
aside::-webkit-scrollbar {
  width: 4px;
}
aside::-webkit-scrollbar-track {
  background: transparent;
}
aside::-webkit-scrollbar-thumb {
  background: #3f3f46;
  border-radius: 4px;
}
</style>
