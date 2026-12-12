import { stopEmote, triggerEmote, triggerSceneEmote } from '~system/RestrictedActions'

// The performer's emotes, played on the local player's own avatar. An emote can only be played on
// the local player, so the performer's own client plays them; everyone else sees them through
// comms. Shared by the performer panel (guitarTest.tsx) and the song timelines
// (show/performer.ts), so the panel shows what the timeline is playing.

// Guitar emotes (tools/emotes/build_guitar.py), looped scene emotes.
export const GUITAR_EMOTES = ['chill', 'strum', 'riff', 'solo', 'shred'] as const
export type GuitarEmote = (typeof GUITAR_EMOTES)[number]

// Built-in emotes for dancing without a guitar (avatar-animations catalog). The first ones loop
// until stopped or replaced; the rest play once and return to idle.
export const LOOPING_DANCES = ['dance', 'disco', 'robot', 'tik', 'tektonik', 'hammer', 'clap'] as const
export type AvatarEmote = (typeof LOOPING_DANCES)[number] | 'handsair' | 'headexplode' | 'fistpump' | 'wave'

let playing = ''

export function playingGuitarEmote(): string {
  return playing
}

export function playGuitarEmote(name: GuitarEmote) {
  playing = name
  void triggerSceneEmote({ src: `assets/animations/guitar_${name}_emote.glb`, loop: true })
}

export function playAvatarEmote(name: AvatarEmote) {
  playing = name
  void triggerEmote({ predefinedEmote: name })
}

export function stopGuitarEmote() {
  playing = ''
  void stopEmote({})
}
