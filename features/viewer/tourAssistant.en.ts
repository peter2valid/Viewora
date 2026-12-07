export const TOUR_ASSISTANT_EN = {
  launcher: 'Ask Viewora',
  title: 'Ask Viewora',
  intro: 'Ask about 360 tours, pricing, turnaround or how to get started.',
  inputLabel: 'Ask Viewora a question',
  inputPlaceholder: 'Ask a question…',
  send: 'Send question',
  close: 'Close Ask Viewora',
  voiceStart: 'Speak your question',
  voiceStop: 'Stop listening',
  listening: 'Listening…',
  suggestedLabel: 'Popular questions',
  answerLabel: 'Viewora answer',
  quoteCta: 'Get an instant quote',
  salesCta: 'Talk to sales on WhatsApp',
  salesMessage: (tourTitle?: string, tourUrl?: string) => [
    `Hi Viewora, I found you through Ask Viewora${tourTitle ? ` while viewing “${tourTitle}”` : ''}.`,
    'I would like help planning a professional 360° tour.',
    tourUrl ? `Tour link: ${tourUrl}` : '',
  ].filter(Boolean).join('\n\n'),
  prompts: [
    { id: 'pricing', label: 'What does a 360 tour cost?' },
    { id: 'turnaround', label: 'How long does it take?' },
    { id: 'coverage', label: 'Can you cover my type of space?' },
    { id: 'preparation', label: 'How should I prepare?' },
  ],
  answers: {
    pricing: {
      title: 'Pricing is based on the space and work required',
      body: 'The instant quote asks only for the details that affect the job, then calculates from Viewora’s current rate table. That keeps the figure accurate instead of showing an outdated fixed price here.',
    },
    turnaround: {
      title: 'Timing depends on the size and deliverables',
      body: 'Viewora will confirm the shoot date and delivery window after reviewing your space, number of scenes and any extras. Ask sales for the current availability for your location.',
    },
    coverage: {
      title: 'Viewora covers many kinds of spaces',
      body: 'Tours can be planned for homes, rentals, hospitality, healthcare, schools, commercial spaces, land and vehicles. Sales will confirm the right capture plan for anything unusual.',
    },
    preparation: {
      title: 'Prepare the space as you want visitors to see it',
      body: 'Clear personal items and clutter, finish cleaning, switch on working lights and make important areas accessible. Viewora can share a more specific checklist after learning what will be captured.',
    },
    vehicles: {
      title: 'Vehicle experiences can include exterior and interior views',
      body: 'Viewora can present a vehicle with a smooth exterior spin, interior 360° views and detailed close-ups. The exact shot list is agreed before capture.',
    },
    quality: {
      title: 'Quality starts with capture and careful processing',
      body: 'Viewora checks image detail, colour, lighting consistency, panorama seams and the viewing experience across phones and desktops. Enhancement improves the source while protecting a natural, credible look.',
    },
    features: {
      title: 'A tour can do more than show panoramas',
      body: 'Depending on the project, it can include scene navigation, information hotspots, guided journeys, floor or plot maps, galleries, contact actions and an embeddable viewer.',
    },
    hosting: {
      title: 'Tours are delivered as shareable web experiences',
      body: 'A published tour can be opened from a link and embedded on a website. Hosting and ongoing options are confirmed in the quote so the arrangement is clear before work begins.',
    },
    contact: {
      title: 'Viewora sales can help with the next step',
      body: 'Share the kind of space, its location and what you want visitors to do. Sales can then recommend the right capture and delivery plan.',
    },
    fallback: {
      title: 'I do not have a reliable answer for that yet',
      body: 'I can help with Viewora’s 360 tours, pricing, preparation, timing, features, hosting and vehicle experiences. For anything else, talk to sales so you get a confirmed answer.',
    },
  },
} as const

export type TourAssistantIntent = keyof typeof TOUR_ASSISTANT_EN.answers

