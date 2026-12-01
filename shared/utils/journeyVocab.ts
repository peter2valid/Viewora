// Guided tours ("journeys") for every kind of place, not just hospitals.
// The words, starting templates and writing prompts follow the tour's type, so
// an industrial site gets a safety induction, not an outpatient visit.

export interface JourneyStarter { title: string; steps: string[] }

export interface JourneyVocab {
  /** Editor tab name. */
  tab: string
  /** Who is walked through: "patient" / "visitor" / "buyer"… */
  person: string
  people: string
  /** The place, as owners say it: "your hospital", "your site". */
  place: string
  /** Title placeholder for a new journey. */
  example: string
  starters: JourneyStarter[]
  nameIdeas: string[]
}

const BLANK: JourneyStarter = { title: 'Blank tour', steps: [] }

const HOSPITAL: JourneyVocab = {
  tab: 'Patient journeys',
  person: 'patient',
  people: 'patients',
  place: 'your hospital',
  example: 'e.g. Outpatient visit',
  starters: [
    { title: 'Outpatient visit', steps: ['Arrival', 'Reception & registration', 'Triage', 'Waiting area', 'Consultation', 'Laboratory', 'Pharmacy', 'Payment', 'Exit'] },
    { title: 'Lab tests only', steps: ['Arrival', 'Reception', 'Laboratory', 'Payment', 'Exit'] },
    { title: 'Maternity admission', steps: ['Arrival', 'Admissions desk', 'Maternity ward', 'Delivery room', 'Postnatal care', 'Discharge'] },
    { ...BLANK, title: 'Blank journey' },
  ],
  nameIdeas: ['Arrival', 'Parking', 'Reception', 'Registration', 'Triage', 'Waiting area', 'Consultation', 'Laboratory', 'X-ray & imaging', 'Pharmacy', 'Payment', 'Ward', 'Exit'],
}

// Business / institution: industrial sites, offices, schools, facilities.
const COMMERCIAL: JourneyVocab = {
  tab: 'Guided tours',
  person: 'visitor',
  people: 'visitors',
  place: 'your site',
  example: 'e.g. Visitor safety induction',
  starters: [
    { title: 'Visitor safety induction', steps: ['Gate & security check-in', 'Reception & sign-in', 'Protective gear (PPE)', 'Safety briefing', 'Production floor', 'Warehouse', 'Emergency assembly point', 'Exit'] },
    { title: 'Client site tour', steps: ['Arrival', 'Reception', 'Showroom', 'Production floor', 'Quality control', 'Loading bay', 'Meeting room'] },
    { title: 'New staff first day', steps: ['Arrival & parking', 'Reception', 'HR office', 'Workstations', 'Canteen', 'Washrooms', 'Emergency exits'] },
    BLANK,
  ],
  nameIdeas: ['Gate', 'Security check-in', 'Reception', 'PPE station', 'Safety briefing', 'Production floor', 'Workshop', 'Warehouse', 'Loading bay', 'Offices', 'Canteen', 'Assembly point', 'Exit'],
}

const EDUCATION: JourneyVocab = {
  tab: 'Guided tours',
  person: 'visitor',
  people: 'parents and students',
  place: 'your school',
  example: 'e.g. School visit for parents',
  starters: [
    { title: 'School visit for parents', steps: ['Main gate', 'Admissions office', 'Classrooms', 'Library', 'Laboratories', 'Dining hall', 'Dormitories', 'Sports grounds'] },
    { title: 'New student orientation', steps: ['Arrival', 'Admin block', 'Classrooms', 'Library', 'Dining hall', 'Sick bay', 'Exit'] },
    BLANK,
  ],
  nameIdeas: ['Main gate', 'Admissions', 'Classrooms', 'Library', 'Science labs', 'Computer lab', 'Dining hall', 'Dormitories', 'Chapel', 'Sports grounds', 'Sick bay'],
}

const HOSPITALITY: JourneyVocab = {
  tab: 'Guided tours',
  person: 'guest',
  people: 'guests',
  place: 'your hotel',
  example: 'e.g. Guest arrival',
  starters: [
    { title: 'Guest arrival', steps: ['Arrival & parking', 'Reception', 'Lobby & lounge', 'Room', 'Restaurant', 'Pool', 'Gym'] },
    { title: 'Event venue walk-through', steps: ['Arrival', 'Reception', 'Conference hall', 'Breakout rooms', 'Dining area', 'Gardens'] },
    BLANK,
  ],
  nameIdeas: ['Arrival', 'Parking', 'Reception', 'Lobby', 'Room', 'Suite', 'Restaurant', 'Bar', 'Pool', 'Gym', 'Spa', 'Conference hall', 'Gardens'],
}

const RESIDENTIAL: JourneyVocab = {
  tab: 'Guided tours',
  person: 'buyer',
  people: 'buyers and tenants',
  place: 'the property',
  example: 'e.g. Property viewing',
  starters: [
    { title: 'Property viewing', steps: ['Arrival & parking', 'Entrance', 'Living room', 'Kitchen', 'Master bedroom', 'Bedrooms', 'Bathroom', 'Balcony & view'] },
    { title: 'Amenities tour', steps: ['Gate & security', 'Parking', 'Lifts', 'Gym', 'Pool', 'Rooftop', 'Play area'] },
    BLANK,
  ],
  nameIdeas: ['Entrance', 'Living room', 'Kitchen', 'Master bedroom', 'Bedroom', 'Bathroom', 'Balcony', 'Garden', 'Parking', 'Gym', 'Pool', 'Rooftop'],
}

const LAND: JourneyVocab = {
  tab: 'Guided tours',
  person: 'buyer',
  people: 'buyers',
  place: 'the land',
  example: 'e.g. Site visit',
  starters: [
    { title: 'Site visit', steps: ['Access road', 'Main gate', 'Beacons & boundary', 'Plots', 'Water & power', 'Nearby amenities'] },
    BLANK,
  ],
  nameIdeas: ['Access road', 'Gate', 'Beacons', 'Boundary', 'Plots', 'Water point', 'Power line', 'Neighbourhood', 'View'],
}

const DEFAULT_VOCAB: JourneyVocab = { ...COMMERCIAL, place: 'your place', example: 'e.g. First visit' }

const BY_TYPE: Record<string, JourneyVocab> = {
  hospital: HOSPITAL,
  commercial: COMMERCIAL,
  education: EDUCATION,
  hospitality: HOSPITALITY,
  residential: RESIDENTIAL,
  land: LAND,
}

export function journeyVocab(spaceType: string | null | undefined): JourneyVocab {
  return BY_TYPE[spaceType ?? ''] ?? DEFAULT_VOCAB
}

/** Guided tours walk through 360 photos: not for a single car or a group of tours. */
export function journeysAvailable(spaceType: string | null | undefined): boolean {
  return !!spaceType && spaceType !== 'automotive' && spaceType !== 'other'
}

/** The question that gets a good first line out of a non-writer. */
export function journeyPrompt(title: string, v: JourneyVocab): string {
  const t = title.toLowerCase()
  const P = v.people.charAt(0).toUpperCase() + v.people.slice(1)
  if (/ppe|protective|gear/.test(t)) return 'What must they wear here, and where do they collect it?'
  if (/safety|induction|briefing/.test(t)) return 'What are the safety rules? What must they never do on site?'
  if (/assembly|emergency/.test(t)) return 'Where do they go if the alarm sounds, and who counts them?'
  if (/security|check-in|sign-in/.test(t)) return 'What ID do they show, and who signs them in?'
  if (/production|workshop|factory|plant/.test(t)) return 'What is made here? Where must visitors stay?'
  if (/warehouse|store|loading/.test(t)) return 'What happens here? Watch out for forklifts and trucks?'
  if (/arriv|park|entr|gate|access road/.test(t)) return `Where do ${v.people} come in? Where can they park?`
  if (/recept|regist|admission|desk|lobby/.test(t)) return `What should ${v.people} bring, and who do they speak to?`
  if (/triage/.test(t)) return 'What does the nurse check here?'
  if (/wait/.test(t)) return 'Where do they wait, and roughly for how long?'
  if (/consult|doctor|clinic/.test(t)) return 'Who will they see, and what happens in the room?'
  if (/lab|test|sample/.test(t)) return v === HOSPITAL ? 'What tests happen here? Any preparation, like fasting?' : 'What is this lab used for?'
  if (/x-ray|imaging|scan|radiolog/.test(t)) return 'What happens during the scan? How long does it take?'
  if (/pharm/.test(t)) return 'How do they collect their medicine?'
  if (/pay|bill|cash/.test(t)) return 'How can they pay? Cash, M-Pesa, insurance?'
  if (v === HOSPITAL && /ward|room|deliver|maternity|postnatal/.test(t)) return 'What is this room like, and who looks after them here?'
  if (/kitchen|living|bedroom|bath|balcony|room|suite/.test(t)) return 'What stands out here? Size, light, finishes, the view?'
  if (/beacon|boundary|plot/.test(t)) return 'How big is it, and where are the beacons?'
  if (/class|library|dorm|dining|hall|canteen/.test(t)) return `What happens here, and what should ${v.people} know about it?`
  if (/exit|discharge|leav/.test(t)) return 'Where do they leave, and what happens next?'
  return `What happens here? Say it the way you would explain it to ${P.toLowerCase()}.`
}
