/** @jsx ReactEcs.createElement */
import ReactEcs, { Button, Label, ReactEcsRenderer, UiEntity } from '@dcl/sdk/react-ecs'
import { engine } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { comfort, setComfort } from './comfort'

// The calm visuals switch, at the bottom right of every player's screen (see comfort.ts).

function CalmToggle() {
  const on = comfort.on
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { right: 16, bottom: 16 }, flexDirection: 'column', alignItems: 'flex-end', padding: 8 }}
      uiBackground={{ color: Color4.create(0, 0, 0, 0.7) }}
    >
      <Label
        value={on ? 'No flashing lights, gentle sky' : 'Sensitive to flashing lights?'}
        fontSize={12}
        color={Color4.create(0.85, 0.85, 0.85, 1)}
        textAlign="middle-right"
        uiTransform={{ width: 200, height: 18, margin: { bottom: 4 } }}
      />
      <Button
        value={on ? 'Calm visuals: ON' : 'Calm visuals: OFF'}
        fontSize={14}
        color={Color4.White()}
        uiTransform={{ width: 200, height: 32 }}
        uiBackground={{ color: on ? Color4.create(0.1, 0.55, 0.35, 1) : Color4.create(0.25, 0.25, 0.28, 1) }}
        onMouseDown={() => setComfort(!comfort.on)}
      />
    </UiEntity>
  )
}

export function setupCalmUi() {
  // its own renderer, so it sits beside the admin panel's UI instead of replacing it
  ReactEcsRenderer.addUiRenderer(engine.addEntity(), CalmToggle)
}
