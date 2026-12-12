/** @jsx ReactEcs.createElement */
import ReactEcs, { Label, Button, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { COLORS, RADIUS, SPACING, TYPE } from '@dcl/asset-packs/dist/admin-toolkit-ui/panel-api'
import { EFFECT_SETS, EFFECTS, getAppliedEffects } from './effects'
import { SONGS } from './songs'
import { armSong, refusal, songRun, startSongNow, StartSource, stopSong, toggleEffect } from './show'
import { serverAlive } from '../net/clock'
import { MATCH_MIN } from './kickoff'
import { chirpDebug } from './chirp'
import { hasTestAudio, stopTest, testPlay, testRun, testVisualsFrom } from './testPlayer'

// Extra admin-panel tabs for the show: effect presets, the set list and the local test player.
// Mounted from assets/asset-packs/admin_tools/AdminPanel.tsx, so only admins ever see them.

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`
}

function SmallButton(props: { value: string; onClick: () => void; active?: boolean; width?: number }) {
  return (
    <Button
      value={props.value}
      fontSize={TYPE.small}
      color={props.active ? COLORS.textOnPrimary : COLORS.textPrimary}
      uiTransform={{ width: props.width ?? 72, height: 26, margin: { left: SPACING.sm }, borderRadius: RADIUS.sm }}
      uiBackground={{ color: props.active ? COLORS.primary : COLORS.surfaceElevated }}
      onMouseDown={props.onClick}
    />
  )
}

function Row(props: { children?: ReactEcs.JSX.Element[] }) {
  return (
    <UiEntity
      uiTransform={{
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: { top: SPACING.xs, bottom: SPACING.xs }
      }}
    >
      {props.children}
    </UiEntity>
  )
}

function Section(props: { title: string; note?: string; noteLines?: number; children?: ReactEcs.JSX.Element[] }) {
  return (
    <UiEntity
      uiTransform={{
        width: '100%',
        flexDirection: 'column',
        padding: { left: SPACING.xxl, right: SPACING.xxl, top: SPACING.lg, bottom: SPACING.xl }
      }}
    >
      <Label value={`<b>${props.title}</b>`} fontSize={TYPE.title} color={COLORS.textPrimary} textAlign="middle-left" uiTransform={{ width: '100%', height: 22, margin: { bottom: SPACING.xs } }} />
      {props.note ? (
        <Label value={props.note} fontSize={TYPE.small} color={COLORS.textTertiary} textAlign="top-left" textWrap="wrap" uiTransform={{ width: '100%', height: 14 * (props.noteLines ?? 2) + 4, margin: { bottom: SPACING.md } }} />
      ) : null}
      {props.children}
    </UiEntity>
  )
}

let chosenSet = '' // which set of effects the tab lists (local to this admin); '' = the first

export function EffectsTab() {
  const active = getAppliedEffects()
  const effectSet = chosenSet || EFFECT_SETS[0]
  return (
    <Section title="Effect presets" note="Applies for everyone. Sky presets replace each other. During a song, a toggle lasts until the song's next marker.">
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', flexWrap: 'wrap', margin: { bottom: SPACING.sm } }}>
        {EFFECT_SETS.map((set) => (
          <SmallButton value={set} width={84} active={set === effectSet} onClick={() => (chosenSet = set)} />
        ))}
      </UiEntity>
      {EFFECTS.filter((effect) => effect.set === effectSet).map((effect) => {
        const on = active.includes(effect.id)
        return (
          <Row>
            <Label
              value={effect.placeholder ? `${effect.label} <color=#888888>(placeholder)</color>` : effect.label}
              fontSize={TYPE.body}
              color={COLORS.textPrimary}
              textAlign="middle-left"
              uiTransform={{ width: 250, height: 26 }}
            />
            <SmallButton value={on ? 'ON' : 'OFF'} active={on} onClick={() => toggleEffect(effect.id)} />
          </Row>
        )
      })}
    </Section>
  )
}

// Status line with the stop button beside it, at the top of the tab: at the bottom, a long song
// list (and the playing song's markers) pushed it off screen (owner, 2026-11-23).
function StatusBar(props: { text: string; stopLabel: string; onStop: () => void }) {
  return (
    <UiEntity
      uiTransform={{ width: '100%', flexDirection: 'row', alignItems: 'center', padding: SPACING.md, margin: { bottom: SPACING.md }, borderRadius: RADIUS.md }}
      uiBackground={{ color: COLORS.surface }}
    >
      <Label value={props.text} fontSize={TYPE.label} color={COLORS.textPrimary} textAlign="middle-left" textWrap="wrap" uiTransform={{ flexGrow: 1, flexShrink: 1, height: 48 }} />
      <Button
        value={props.stopLabel}
        fontSize={TYPE.small}
        color={Color4.White()}
        uiTransform={{ width: 80, height: 26, flexShrink: 0, margin: { left: SPACING.sm }, borderRadius: RADIUS.sm }}
        uiBackground={{ color: COLORS.danger }}
        onMouseDown={props.onStop}
      />
    </UiEntity>
  )
}

// What the chirp detector hears, for calibrating it on the real stream.
function chirpStatus(): string {
  const band = chirpDebug.loudest < 0 ? 'silence' : `loudest band ${chirpDebug.loudest}`
  return `Sync chirp · ${band} · last heard: ${chirpDebug.lastHit || 'none yet'}`
}

const SOURCE_LABELS: Record<StartSource, string> = {
  none: '',
  'local-chirp': 'synced to the chirp heard here',
  'local-kickoff': "synced to the song's opening heard here",
  'server-chirp': 'synced to a chirp another player heard',
  timer: 'no chirp heard: started by the 10 s timer',
  now: 'started with Start now',
  test: 'test player'
}

const REFUSAL_SHOW_MS = 10000

// Server state, and why it last refused a command from this admin (shown for 10 s).
function serverStatus(): string {
  const server = serverAlive() ? 'Server connected' : '<color=#ff6666>Server not connected: commands wait until it is</color>'
  const refused = refusal.text && Date.now() - refusal.at < REFUSAL_SHOW_MS ? ` · <color=#ff6666>refused: ${refusal.text}</color>` : ''
  return server + refused
}

function songStatus(): string {
  const song = songRun.song
  if (song === null || songRun.phase === 'idle') return 'No song running'
  if (songRun.phase === 'listening') {
    return `<b>${song.title}</b> · armed, listening for the chirp or the kickoff (10 s timer) · match ${songRun.listenBest.toFixed(2)} (needs ${MATCH_MIN})`
  }
  const next = song.markers[songRun.nextMarker]
  const nextText = next ? ` · next: ${next.label} at ${formatTime(next.at)}` : ''
  const source = SOURCE_LABELS[songRun.source] ? ` · ${SOURCE_LABELS[songRun.source]}` : ''
  return `<b>${song.title}</b> · ${formatTime(songRun.time)} / ${formatTime(song.end)}${nextText}${source}`
}

export function SongsTab() {
  return (
    <Section title="Set list" noteLines={5} note="Arm a song, then start the backing track: each visitor's timeline starts when their stream plays the sync chirp before the song (or matches the song's opening). Visitors who miss it follow a chirp another player heard; with none within 10 s of Arm, the song starts anyway. Start now skips the detection.">
      <StatusBar text={songStatus()} stopLabel="Stop song" onStop={() => stopSong()} />
      <Label value={serverStatus()} fontSize={TYPE.small} color={COLORS.textTertiary} textAlign="middle-left" uiTransform={{ width: '100%', height: 18 }} />
      <Label value={chirpStatus()} fontSize={TYPE.small} color={COLORS.textTertiary} textAlign="middle-left" uiTransform={{ width: '100%', height: 18 }} />
      {SONGS.map((song) => {
        const current = songRun.song?.id === song.id && songRun.phase !== 'idle'
        return (
          <Row>
            <Label
              value={`${song.title} <color=#888888>${formatTime(song.end)}</color>`}
              fontSize={TYPE.body}
              color={current ? COLORS.primary : COLORS.textPrimary}
              textAlign="middle-left"
              uiTransform={{ width: 210, height: 26 }}
            />
            <UiEntity uiTransform={{ flexDirection: 'row' }}>
              <SmallButton value="Arm" active={current} onClick={() => armSong(song.id)} width={52} />
              <SmallButton value="Start now" onClick={() => startSongNow(song.id)} width={76} />
            </UiEntity>
          </Row>
        )
      })}
    </Section>
  )
}

function testStatus(): string {
  const song = SONGS.find((x) => x.id === testRun.songId)
  if (testRun.mode === 'idle' || !song) return testRun.error ? `<color=#ff6666>${testRun.error}</color>` : 'Nothing playing'
  if (testRun.mode === 'loading') return `<b>${song.title}</b> · loading…`
  const next = songRun.song ? song.markers[songRun.nextMarker] : undefined
  const nextText = next ? ` · next: ${next.label} at ${formatTime(next.at)}` : ''
  const muted = testRun.mode !== 'visuals' ? '' : testRun.noAudio ? ' (visuals only: no audio for this song here)' : ' (visuals only, muted)'
  return `<b>${song.title}</b>${muted} · ${formatTime(testRun.time)} / ${formatTime(song.end)}${nextText}`
}

export function TestTab() {
  const current = SONGS.find((x) => x.id === testRun.songId && testRun.mode !== 'idle')
  return (
    <Section
      title="Test player"
      noteLines={4}
      note="Heard by you alone. Plays the backing track and runs its timeline in sync. Songs marked Visuals have no audio in this scene (the published scene bundles only some): their timeline runs muted. Jumping to a marker replays the visuals muted."
    >
      <StatusBar text={testStatus()} stopLabel="Stop" onStop={() => stopTest()} />
      {current ? (
        <UiEntity uiTransform={{ width: '100%', flexDirection: 'column', margin: { bottom: SPACING.md } }}>
          {current.markers.map((mk) => (
            <Row>
              <Label value={`${formatTime(mk.at)}  ${mk.label}`} fontSize={TYPE.small} color={COLORS.textSecondary} textAlign="middle-left" uiTransform={{ width: 250, height: 22 }} />
              <SmallButton value="From here" onClick={() => testVisualsFrom(current.id, mk.at)} width={76} />
            </Row>
          ))}
        </UiEntity>
      ) : null}
      {SONGS.map((song) => {
        const playing = testRun.songId === song.id && testRun.mode !== 'idle'
        return (
          <Row>
            <Label
              value={`${song.title} <color=#888888>${formatTime(song.end)}</color>`}
              fontSize={TYPE.body}
              color={playing ? COLORS.primary : COLORS.textPrimary}
              textAlign="middle-left"
              uiTransform={{ width: 250, height: 24 }}
            />
            <SmallButton value={playing ? 'Restart' : hasTestAudio(song) ? 'Play' : 'Visuals'} active={playing} onClick={() => testPlay(song.id)} width={64} />
          </Row>
        )
      })}
    </Section>
  )
}
