<template>
  <div class="h-full flex flex-col items-center justify-center animate-in fade-in duration-300">

    <!-- UPGRADE WALL: space limit reached -->
    <div v-if="atSpaceLimit" class="flex-1 flex items-center justify-center p-6 md:p-12 w-full">
      <div class="max-w-md w-full card-glass p-12 text-center shadow-2xl relative overflow-hidden group">
        <div class="absolute top-0 left-0 w-full h-1.5 bg-main"></div>
        <div class="absolute top-0 right-0 w-64 h-64 bg-main/5 blur-[100px] pointer-events-none"></div>
        <div class="w-16 h-16 bg-surface-alt text-main rounded-2xl flex items-center justify-center mx-auto mb-8 border border-border shadow-inner relative z-10">
          <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
        </div>
        <h2 class="text-2xl font-black tracking-tight text-main mb-4 relative z-10">Tour Limit Reached</h2>
        <p class="text-dim text-sm font-bold leading-relaxed mb-4 relative z-10">
          You've used all <span class="text-main">{{ planStore.plan?.max_active_spaces }}</span> tour slots on your {{ planStore.plan?.name || 'Free' }} plan.
        </p>
        <p class="text-dim text-sm leading-relaxed mb-10 relative z-10">Upgrade to create more tours and unlock additional storage.</p>
        <NuxtLink to="/app/billing" class="btn btn-primary w-full !py-5 shadow-2xl relative z-10">
          Upgrade Plan
        </NuxtLink>
        <NuxtLink to="/app/spaces" class="block mt-4 text-xs font-bold text-dim hover:text-main transition-colors relative z-10">Back to Tours</NuxtLink>
      </div>
    </div>

    <!-- STEP 1: Type Selection -->
    <div v-else-if="step === 1" class="w-full max-w-[900px] mt-6 md:mt-12 px-4 flex flex-col items-center">
      <div class="text-center mb-8 md:mb-12 w-full">
        <h1 class="text-3xl md:text-4xl font-extrabold text-main mb-3 md:mb-4 tracking-tighter">What are you creating?</h1>
        <p class="text-sm md:text-base text-dim max-w-lg mx-auto">Choose the closest match. You can change details later.</p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-5 w-full max-w-[800px] mx-auto">
        <button
          v-for="option in typeOptions" 
          :key="option.id"
          type="button"
          class="create-type-option flex w-full min-h-24 items-center p-4 text-left md:min-h-32 md:p-7 rounded-2xl transition-colors duration-150 border border-zinc-700/40 bg-zinc-800 hover:bg-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white group relative overflow-hidden"
          :class="[
            selectedType === option.id 
              ? 'ring-1 ring-zinc-400 bg-[#121214]'
              : 'hover:border-white/10'
          ]"
          :aria-pressed="selectedType === option.id"
          @click="selectType(option.id)"
        >
          <div 
            class="w-12 h-12 md:w-16 md:h-16 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-150 z-10"
            :class="selectedType === option.id ? 'bg-white text-black' : 'bg-white/10 text-white group-hover:bg-white/20'"
          >
            <!-- Property -->
            <svg v-if="option.id === 'residential'" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="md:w-8 md:h-8"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
            <!-- Car -->
            <svg v-else-if="option.id === 'automotive'" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="md:w-8 md:h-8"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg>
            <!-- Business -->
            <svg v-else-if="option.id === 'commercial'" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="md:w-8 md:h-8"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/></svg>
            <!-- Hospital -->
            <svg v-else-if="option.id === 'hospital'" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="md:w-8 md:h-8"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>
            <!-- Land -->
            <svg v-else-if="option.id === 'land'" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" class="md:w-8 md:h-8"><path d="M3 8l6-3 6 3 6-3v11l-6 3-6-3-6 3z"/><path d="M9 5v11"/><path d="M15 8v11"/></svg>
            <!-- Multiple -->
            <svg v-else-if="option.id === 'other'" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="md:w-8 md:h-8"><rect x="2" y="2" width="8" height="8" rx="2" ry="2"/><rect x="14" y="2" width="8" height="8" rx="2" ry="2"/><rect x="2" y="14" width="8" height="8" rx="2" ry="2"/><rect x="14" y="14" width="8" height="8" rx="2" ry="2"/></svg>
          </div>
          <div class="ml-4 md:ml-5 flex-1 z-10">
            <h3 class="text-base md:text-xl font-bold text-white leading-tight">{{ option.title }}</h3>
            <p class="text-[13px] md:text-sm text-zinc-300 mt-1.5 leading-snug group-hover:text-white transition-colors">{{ option.description }}</p>
          </div>
        </button>
      </div>

      <p class="mt-6 text-[13px] text-dim font-medium text-center">Choose a type to continue.</p>
      <!-- No 360° photos yet: we can shoot it. A quiet link, not a second button. -->
      <p v-if="quoteEngine" class="mt-3 text-[13px] text-dim text-center">
        No 360° camera?
        <NuxtLink to="/quote?from=app&src=app-create" class="inline-flex items-center min-h-[48px] font-semibold text-main underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white rounded">We can shoot it. Get a price</NuxtLink>
      </p>
    </div>

    <!-- STEP 2: Basic Setup -->
    <div v-else-if="step === 2" class="w-full max-w-[600px] mt-12 px-4 sm:px-6 flex flex-col items-center animate-in slide-in-from-right-4 duration-300">
      <div class="mb-8 w-full">
        <button @click="step = 1" class="text-sm font-semibold text-dim hover:text-main mb-8 flex items-center gap-1 transition-colors">
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
          Back
        </button>
        <template v-if="isCar">
          <h1 class="text-3xl font-bold text-main mb-2 tracking-tight">Name the car</h1>
          <p class="text-base text-dim">Buyers see this name. You can change it later.</p>
        </template>
        <template v-else>
          <div class="inline-flex items-center gap-2 px-3 py-1.5 bg-surface-alt text-main rounded-lg text-[13px] font-bold mb-4 border border-border">
            Creating: {{ selectedOptionData?.title }}
          </div>
          <h1 class="text-3xl font-bold text-main mb-2 tracking-tight">Basic Setup</h1>
          <p class="text-base text-dim">Give your tour a name to start building.</p>
          <ol v-if="isHospital" class="mt-5 grid gap-2 text-sm text-dim">
            <li class="flex gap-3"><span class="w-6 h-6 shrink-0 rounded-full bg-surface-alt border border-border grid place-items-center text-[11px] font-bold text-main">1</span>Upload your 360° photos and link the rooms.</li>
            <li class="flex gap-3"><span class="w-6 h-6 shrink-0 rounded-full bg-surface-alt border border-border grid place-items-center text-[11px] font-bold text-main">2</span>In <b class="text-main">&nbsp;Patient journeys</b>, list the steps of a visit and say what happens at each.</li>
            <li class="flex gap-3"><span class="w-6 h-6 shrink-0 rounded-full bg-surface-alt border border-border grid place-items-center text-[11px] font-bold text-main">3</span>Publish. Patients press play and are walked through it.</li>
          </ol>
        </template>
      </div>

      <div class="w-full card-glass p-6 md:p-10 rounded-2xl space-y-6">
        <div class="space-y-2">
          <label for="create-name" class="text-sm font-bold text-main">{{ isCar ? 'Car' : 'Tour Name' }} <span v-if="!isCar" class="text-red-500">*</span></label>
          <input
            ref="tourNameInput"
            id="create-name"
            v-model="tourName" 
            type="text" 
            :placeholder="isCar ? 'e.g. 2019 Toyota Prado TX' : isHospital ? 'e.g. Riverside Hospital' : 'e.g. 123 Main Street'" 
            autofocus
            @keydown.enter="handleCreateTour"
            class="w-full px-4 py-3.5 bg-surface-alt border border-border rounded-xl text-main text-base outline-none focus:bg-surface focus:border-main focus:ring-1 focus:ring-main transition-all placeholder:text-dim"
          />
        </div>
        
        <!-- A car is sold from wherever it is parked: no location to ask for. -->
        <div v-if="!isCar" class="space-y-2">
          <label class="text-sm font-bold text-main">Location <span class="text-dim font-normal">(Optional)</span></label>
          <input 
            v-model="locationText" 
            type="text" 
            placeholder="City, Neighborhood etc." 
            class="w-full px-4 py-3.5 bg-surface-alt border border-border rounded-xl text-main text-base outline-none focus:bg-surface focus:border-main focus:ring-1 focus:ring-main transition-all placeholder:text-dim"
          />
        </div>

        <div v-if="errorMsg" class="p-3 bg-red-50 text-red-600 text-sm font-medium rounded-lg border border-red-100">
          {{ errorMsg }}
        </div>

        <div class="pt-4">
          <button 
            class="btn btn-primary w-full !h-14 !rounded-xl"
            :disabled="!tourName.trim() || creating"
            @click="handleCreateTour"
          >
            <div v-if="creating" class="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
            {{ creating ? (isCar ? 'Opening the editor…' : 'Creating Tour...') : (isCar ? 'Start' : 'Create Tour') }}
          </button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from 'vue'
import { definePageMeta, navigateTo } from '#imports'
import { useSpaces } from '~/composables/useSpaces'
import { usePlanStore } from '~/stores/plan'

definePageMeta({
  layout: 'app',
  middleware: 'auth'
})

const { createSpace } = useSpaces()
const analytics = useAnalytics()
const planStore = usePlanStore()

// Always refresh usage on mount so the limit check is never stale
onMounted(() => { planStore.fetchSubscriptionStatus().catch(() => {}) })

const step = ref(1)
const selectedType = ref<string>('')
const tourName = ref('')
const locationText = ref('')
const creating = ref(false)
const errorMsg = ref<string | null>(null)
const tourNameInput = ref<HTMLInputElement | null>(null)

const atSpaceLimit = computed(() => {
  const max = planStore.plan?.max_active_spaces ?? Infinity
  const used = planStore.usage?.active_spaces_count ?? 0
  return used >= max
})

const quoteEngine = useRuntimeConfig().public.quoteEngine

const typeOptions = [
  { id: 'residential', title: 'Property / Space', description: 'Apartments, Airbnb, hotels, car showrooms' },
  { id: 'automotive', title: 'Car / Vehicle', description: 'One car: photos around it, plus 360° interior' },
  { id: 'commercial', title: 'Business / Institution', description: 'Schools, offices, showrooms, facilities' },
  { id: 'land', title: 'Land / Plots', description: 'Drone views, plot boundaries, beacons' },
  { id: 'hospital', title: 'Hospital / Clinic', description: 'Walk patients through a visit, from the gate to the exit' },
  { id: 'other', title: 'Multiple Items', description: 'Show multiple tours in one link' },
]

const selectedOptionData = computed(() => typeOptions.find(o => o.id === selectedType.value))
const isCar = computed(() => selectedType.value === 'automotive')
const isHospital = computed(() => selectedType.value === 'hospital')

async function selectType(type: string) {
  selectedType.value = type
  step.value = 2
  await nextTick()
  tourNameInput.value?.focus()
}

const handleCreateTour = async () => {
  if (!tourName.value.trim() || !selectedType.value || creating.value) return

  if (atSpaceLimit.value) {
    navigateTo('/app/billing')
    return
  }

  creating.value = true
  errorMsg.value = null
  
  try {
    const space = await createSpace({
      title: tourName.value,
      space_type: selectedType.value,
      location_text: (!isCar.value && locationText.value) || undefined
    })

    analytics.track('space_created', { space_type: selectedType.value })

    // Auto route to the UPLOAD SCREEN! (360 Tab within the Editor)
    // A car starts on step 1, its exterior spin; everything else on the 360 upload.
    navigateTo(`/app/spaces/${space.id}?tab=${selectedType.value === 'automotive' ? 'car' : '360'}`)
  } catch (e: any) {
    errorMsg.value = e.data?.statusMessage ?? e.message ?? 'Failed to create tour.'
    creating.value = false
  }
}
</script>
