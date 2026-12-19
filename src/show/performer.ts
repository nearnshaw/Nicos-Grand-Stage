import { engine } from '@dcl/sdk/ecs'
import { playAvatarEmote, playGuitarEmote, stopGuitarEmote } from '../performerEmote'
import { getGuitar, GuitarId, isLocalPerformer, setGuitar } from '../sceneWearables'
import { songRun } from './show'
import { PerformerCue, PerformerPart } from './songs'

// The performer's emotes and guitar, following the running song's cues (songs.ts → performer).
// Runs on the performer's own client, the only one that can play an emote on their avatar;
// everyone else sees it through comms. Nobody else's avatar plays them (owner, 2026-12-19: not
// the admin test player's either), except in a song's `crowd` windows (Demasiado's later
// sections), where every other client plays the same emotes on its own avatar as air guitar. An
// emote there starts at each cue, so a player who walks off is left alone until the next one.
// Both change only when the cues ask for something new, so a pick from the performer panel holds
// until the next change. When the song ends or is stopped, the emote stops and the guitar stays.

const LEAD = 0.05 // seconds: an emote starts this much before its time, for the blend in
const HIT_HOLD = 0.7 // seconds a strum lasts after a hit; closer hits make one longer strum
const GUITAR_LEAD = 1 // seconds: a guitar change is sent this early, so the wearable has loaded

function cueAt(cues: PerformerCue[], time: number): PerformerCue | null {
  let current: PerformerCue | null = null
  for (const cue of cues) {
    if (cue.at - LEAD > time) break
    current = cue
  }
  return current
}

// What the cues ask the avatar to do at `time`, as a key that changes when the emote must change
// ('' = nothing). A one-shot dance's key carries its cue time, so each cue plays it again.
function wantedAt(cues: PerformerCue[], time: number): { key: string; play: () => void } {
  const cue = cueAt(cues, time)
  if (cue?.hits !== undefined) {
    const on = cue.hits.some((hit) => time >= hit - LEAD && time < hit + HIT_HOLD)
    return on ? { key: 'strum', play: () => playGuitarEmote('strum') } : { key: '', play: stopGuitarEmote }
  }
  const emote = cue?.emote
  if (emote !== undefined) return { key: emote, play: () => playGuitarEmote(emote) }
  const dance = cue?.dance
  if (dance !== undefined) return { key: `${dance}@${cue!.at}`, play: () => playAvatarEmote(dance) }
  return { key: '', play: stopGuitarEmote }
}

// The guitar the cues ask for at `time` (null: none).
function guitarAt(part: PerformerPart, time: number): GuitarId | null {
  let guitar = part.guitar
  for (const cue of part.cues) {
    if (cue.at - GUITAR_LEAD > time) break
    if (cue.guitar !== undefined) guitar = cue.guitar
  }
  return guitar
}

// For the performer panel: where the running song is and which cue the performer is on.
export function performerStatus(): string {
  const part = songRun.song?.performer
  if (songRun.phase !== 'playing' || part === undefined) return ''
  const t = songRun.time
  const time = `${Math.floor(Math.max(0, t) / 60)}:${(Math.max(0, t) % 60).toFixed(2).padStart(5, '0')}`
  return `${songRun.song!.title} ${time} · ${cueAt(part.cues, t)?.label ?? '—'} · started by ${songRun.source}`
}

export function setupPerformer() {
  let appliedKey = ''
  let wantedGuitar: GuitarId | null | undefined = undefined // undefined: no song driving it
  let active = false // a song's cues are driving the emote

  engine.addSystem(() => {
    const song = songRun.song
    const performer = isLocalPerformer()
    const playing = songRun.phase === 'playing' ? song?.performer : undefined
    const t = songRun.time
    const airGuitar = !performer && (playing?.crowd?.some(([from, to]) => t >= from - LEAD && t < to) ?? false)
    const part = performer || airGuitar ? playing : undefined
    if (part === undefined) {
      if (active) {
        active = false
        if (appliedKey !== '') stopGuitarEmote()
        appliedKey = ''
      }
      wantedGuitar = undefined
      return
    }

    if (performer) {
      const guitar = guitarAt(part, songRun.time)
      if (guitar !== wantedGuitar) {
        wantedGuitar = guitar
        if ((getGuitar() ?? null) !== guitar) setGuitar(guitar ?? undefined)
      }
    }

    const wanted = wantedAt(part.cues, songRun.time)
    if (active && wanted.key === appliedKey) return
    active = true
    appliedKey = wanted.key
    wanted.play()
  })
}
