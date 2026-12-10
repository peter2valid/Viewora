// Every word a screen shows a visitor, in one place so a Swahili copy can be
// added next to it. Plain Kenyan English; keep it short.
export const SCREEN_TEXT = {
  /** The play button on a video's still (screen readers get the title too). */
  play: (title: string) => `Play ${title}`,
  /** A video playing silently on the wall: tap to hear it. */
  sound: (title: string) => `${title}: turn the sound on`,
  /** The hint on a silent video. */
  tapForSound: 'Tap for sound',
  /** A live map, before it takes touches. */
  useMap: (title: string) => `${title}: tap to move the map`,
  useMapBadge: 'Tap to use the map',
  /** Slow connection: the map isn't loaded until asked for. */
  loadMap: 'Tap to load the map',
  /** A picture: opens full size. */
  seePicture: (title: string) => `${title}: see it full size`,
  /** A video in use: a tap on it pauses or plays. */
  playing: (title: string) => `${title}: tap to pause or play`,
  /** Controls inside a screen in use. */
  pause: 'Pause',
  resume: 'Play',
  soundOn: 'Turn the sound on',
  soundOff: 'Turn the sound off',
  fullScreen: 'Full screen',
  exitFullScreen: 'Leave full screen',
  close: (title: string) => `Close ${title}`,
  /** Shown on the screen when its video or map fails to load. */
  failed: "This couldn't load. Check your connection and tap to try again.",
  /** Editor: what a click on a screen does. */
  editAria: (title: string) => `${title}: edit this screen`,
  /** Editor: a screen traced before its content was chosen. */
  empty: 'Choose what this screen shows',
  /** Default name when the owner gives none. */
  untitled: 'Screen',
} as const
