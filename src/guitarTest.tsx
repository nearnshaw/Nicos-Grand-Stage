/** @jsx ReactEcs.createElement */
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { GUITAR_EMOTES, playGuitarEmote, playingGuitarEmote, stopGuitarEmote } from './performerEmote'
import { getGuitar, GuitarId, isLocalPerformer, setGuitar } from './sceneWearables'
import { performerStatus } from './show/performer'

// Performer panel (bottom-left), shown to the performer alone: pick the guitar everyone sees them
// wear, and loop a guitar emote. During a song the timeline (show/performer.ts) also changes the
// emote at its cues; a pick here holds until the next cue. Remove setupGuitarTest() from index.ts to hide it.
const GUITAR_LABELS: [GuitarId, string][] = [
  ['prs', 'PRS'],
  ['ibanez', 'Ibanez'],
  ['samick', 'Samick'],
  ['ibanez7', 'Ibanez 7'],
  ['acoustic', 'Acoustic'],
  ['bass', 'Bass']
]
function Btn(props: { value: string; active: boolean; onClick: () => void }) {
  return (
    <Button
      value={props.value}
      fontSize={14}
      color={Color4.White()}
      uiTransform={{ width: 78, height: 30, margin: { right: 6 } }}
      uiBackground={{ color: props.active ? Color4.create(0.85, 0.35, 0.1, 1) : Color4.create(0.25, 0.25, 0.28, 1) }}
      onMouseDown={props.onClick}
    />
  )
}

function Line(props: { title: string; children?: ReactEcs.JSX.Element[] }) {
  return (
    <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'center', margin: { bottom: 6 } }}>
      <Label value={props.title} fontSize={14} color={Color4.White()} textAlign="middle-left" uiTransform={{ width: 60, height: 30 }} />
      {props.children}
    </UiEntity>
  )
}

function GuitarTest() {
  if (!isLocalPerformer()) return null
  const guitar = getGuitar()
  const pick = (id: GuitarId | undefined) => () => setGuitar(id)
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { left: 16, bottom: 120 }, flexDirection: 'column', padding: 10 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.7) }}
    >
      <Line title="Guitar">
        {GUITAR_LABELS.map(([id, label]) => (
          <Btn value={label} active={guitar === id} onClick={pick(id)} />
        ))}
        <Btn value="None" active={guitar === undefined} onClick={pick(undefined)} />
      </Line>
      <Line title="Emote">
        {GUITAR_EMOTES.map((name) => (
          <Btn value={name} active={playingGuitarEmote() === name} onClick={() => playGuitarEmote(name)} />
        ))}
        <Btn value="Stop" active={false} onClick={stopGuitarEmote} />
      </Line>
      {performerStatus() !== '' && (
        <Label value={performerStatus()} fontSize={13} color={Color4.White()} textAlign="middle-left" uiTransform={{ height: 22 }} />
      )}
    </UiEntity>
  )
}

export function setupGuitarTest() {
  // its own renderer, so it sits beside the admin panel's UI instead of replacing it
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), GuitarTest)
}
