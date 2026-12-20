export async function attachPanel(values, keys, snapshot) {
  const {mountTweakbar} = await import('@field-panel')
  window.render_game_to_text = () => JSON.stringify(snapshot())
  const panel = mountTweakbar({values, keys, snapshot, controls:{
    response:{min:2,max:20,step:.25,label:'카메라 추적'}
  }})
  if (!panel) return
  panel.gui.domElement.dataset.debug="true"
  panel.gui.hide()
  const flip = event => {
    if (event.code !== 'F2' || event.repeat) return
    event.preventDefault()
    panel.gui.show(panel.gui._hidden)
  }
  window.addEventListener('keydown',flip)
  import.meta.hot?.dispose(() => {
    window.removeEventListener('keydown',flip)
    panel.destroy()
    delete window.render_game_to_text
  })
}
