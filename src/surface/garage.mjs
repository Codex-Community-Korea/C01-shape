import {rover,post} from '../planet/rover.mjs'
import {createRoverUpgrades} from '../planet/rover-upgrades.mjs'
import {createRideView} from '../art/ride.mjs'
import {delta} from '../planet/terrain.mjs'

export function createGarage(scene,camera,ground,trip){
  const car=rover(),posts=[post(),post(),post()]
  const upgrades=createRoverUpgrades(car)
  const view=createRideView(camera,ground)
  scene.add(car,...posts)
  let last=0
  function render(time,p){
    const pos=trip.riding?p:trip.park
    const nearby=point=>({x:p.x+delta(point.x-p.x),z:p.z+delta(point.z-p.z)})
    view.pose(car,nearby(pos),trip.yaw,Math.min(.15,time-last))
    last=time
    car.roll(trip.roll())
    const state={time,speed:trip.speed,power:trip.charge,cargo:trip.cargo,steer:trip.steer,samples:trip.samples}
    car.update(state)
    upgrades.update(state)
    while(posts.length<trip.survey.state.posts.length){
      const model=post()
      scene.add(model)
      posts.push(model)
    }
    posts.forEach((model,i)=>{
      const station=trip.survey.state.posts[i]
      model.visible=!!station
      if(station){
        const {x,z}=nearby(station)
        model.position.set(x,ground.height(x,z),z)
      }
    })
  }
  return {render,view,car,disposeUpgrades:upgrades.dispose}
}
