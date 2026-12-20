import {createHorizon} from '../planet/horizon.mjs'
import {createWeather} from '../planet/weather.mjs'
import {createContact} from '../planet/contact.mjs'

// Construct after the garage. Sampling joints after the pose update keeps the
// footprints and the four tyre shadows attached on slopes and across seams.
export function createEnvironment(scene,ground,pilot,trip,car){
  const horizon=createHorizon(scene,ground)
  const weather=ground.districts?createWeather(scene,ground):null
  const contact=car?createContact(scene,ground,pilot,car):null
  function update(camera,time,hour,player,walking,low=false,field,observer=player,heading=player.heading){
    horizon.update(camera,hour,low)
    const riding=trip.riding
    contact?.update({player,walking,riding,hour,low})
    if(!weather)return
    const filming=observer!==player
    weather.update({
      time,hour,low,player:observer,walking:walking||filming,riding:riding&&!filming,
      yaw:riding?trip.yaw:heading,speed:filming?0:riding?trip.speed:player.speed,
      gust:!filming&&field?.window&&field.action==='wind'?field.meter:undefined
    })
  }
  function dispose(){
    horizon.dispose()
    weather?.dispose()
    contact?.dispose()
  }
  return {update,dispose,reset(){weather?.reset()}}
}
