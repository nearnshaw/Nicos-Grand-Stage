/** @jsx ReactEcs.createElement */
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { stopEmote, triggerSceneEmote } from '~system/RestrictedActions'
import { getGuitar, GuitarId, setGuitar } from './sceneWearables'

// Throwaway test panel (bottom-left): pick a guitar wearable and loop a guitar emote.
// Remove setupGuitarTest() from index.ts to hide it.
const GUITAR_LABELS: [GuitarId, string][] = [
  ['prs', 'PRS'],
  ['ibanez', 'Ibanez'],
  ['samick', 'Samick'],
  ['ibanez7', 'Ibanez 7'],
  ['acoustic', 'Acoustic'],
  ['bass', 'Bass']
]
const EMOTES = ['chill', 'strum', 'riff', 'solo', 'shred']
let playing = ''

function play(name: string) {
  playing = name
  void triggerSceneEmote({ src: `assets/animations/guitar_${name}_emote.glb`, loop: true })
}

function stop() {
  playing = ''
  void stopEmote({})
}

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
        {EMOTES.map((name) => (
          <Btn value={name} active={playing === name} onClick={() => play(name)} />
        ))}
        <Btn value="Stop" active={false} onClick={stop} />
      </Line>
    </UiEntity>
  )
}

export function setupGuitarTest() {
  // its own renderer, so it sits beside the admin panel's UI instead of replacing it
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), GuitarTest)
}
