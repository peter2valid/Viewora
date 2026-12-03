// Every word Object Spotlight shows a visitor, in one place so a Swahili copy
// can be added next to it. Plain Kenyan English; keep it short.
export const SPOT_TEXT = {
  close: 'Close',
  /** Folded label: opens the description again. */
  read: 'Read',
  /** Folded label, when the object is wider than the screen. */
  dragHint: 'Drag to see all of it',
  /** The whole-object strip on phones (screen readers). */
  overview: (title: string) => `${title}, the whole of it: open full screen`,
  /** Full-screen picture wider than the screen. */
  dragAlong: 'Drag to look along it',
  showDescription: (title: string) => `${title}: show the description`,
  /** The label tag on an object (screen readers). */
  tagAria: (title: string) => `${title}: show details`,
  editTag: (title: string) => `${title}: drag to move the tag, click to play`,
  /** Editor: a highlight drawn in the editor (its tag sits on the outline). */
  editHighlightTag: (title: string) => `${title}: click to see it as visitors do`,
  /** Editor: the button in a highlight's panel that opens its settings. */
  edit: 'Edit this highlight',
  /** The WhatsApp button in the panel. */
  ask: 'Ask about this',
  askAria: (title: string) => `Ask the owner about ${title} on WhatsApp`,
  /** The message the visitor sends; {object}, {place} and {link} are filled in. */
  askMessage: (object: string, place: string, link: string) =>
    `Hi, I'm asking about the ${object} at "${place}".` + (link ? `\n\nTour link: ${link}` : '') + '\n\nCould you tell me more?',
} as const
