// Camera zoom comes from the Image Capture spec, which TypeScript's DOM types leave out.
// Chrome (Android) and Safari 17+ support it.
interface MediaTrackCapabilities {
  zoom?: { min: number; max: number; step?: number };
}

interface MediaTrackConstraintSet {
  zoom?: ConstrainDouble;
}

interface MediaTrackSettings {
  zoom?: number;
}
