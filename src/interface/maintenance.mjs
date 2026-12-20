import {button,dialog} from './ui.mjs'
import {labels} from '../surface/economy.mjs'
import {bill,affordable} from '../surface/work.mjs'
export function maintenance(work,near){
  const e=work.economy
  const action=(id,stat)=>{
    const installed=e.upgrades[id]>0
    const detail=installed?'장착 완료':bill(id)
    const command=installed?'close':near&&affordable(e,id)?'install-':'find-'
    const hint=installed?'':command==='install-'?'장착':'추적'
    return button(installed?'close':command+id,labels[id]+'<small>　'+stat+'</small>',detail+'　'+hint,installed?'equipped':'')
  }
  dialog('KITE 01   /   SERVICE','기체 정비',
    '<p>'+(near?'재료가 준비된 부품을 장착하세요.':'부품을 추적한 뒤 기체 발판으로 돌아오세요.')+'</p>',
    (near&&e.repaired?button('hangar','지구 귀환 준비','출격','primary'):'')+
    action('engine','속도 +18%')+action('gyro','선회 +24%')+action('shield','피해 2회 흡수')+button('close','돌아가기','Esc'),true)
}
