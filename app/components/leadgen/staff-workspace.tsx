'use client'
import {lazy} from 'react'
import {staffApi} from './api'
import type {Session} from './types'
import type {Page} from '../../lib/team-navigation'
import type {Area} from '../corporate/office-navigation'

export type WorkspaceMode = 'access' | 'finance' | 'core' | 'workspace' | 'manager' | 'admin' | 'owner' | 'tech' | 'operations' | 'supervisor'

const CoreWorkspace=lazy(()=>import('../corporate/workspace').then(module=>({default:module.CorporatePanel})))
const SignInAccess=lazy(()=>import('../auth/access').then(m=>({default:m.SignInAccess})))
const ManagerWorkspace=lazy(()=>import('../manager/workspace').then(module=>({default:module.ManagerWorkspace})))
const AdminWorkspace=lazy(()=>import('./workspace').then(module=>({default:module.LeadgenWorkspace})))
const RoleWorkspace=lazy(()=>import('../roles/workspace').then(module=>({default:module.RoleWorkspace})))
const OperationsWorkspace=lazy(()=>import('../operations/workspace').then(module=>({default:module.OperationsWorkspace})))

const BuyerWorkspace=lazy(()=>import('../buying/buyer-workspace').then(m=>({default:m.BuyerWorkspace})))
const PartnerTracker=lazy(()=>import('../buying/aio-tracker').then(m=>({default:m.BuyerTracker})))

export default function StaffPanel({session,page,personal}:{session:Session;page:Page;personal:boolean}){
  switch(page.panel){
    case 'core':return <CoreWorkspace session={session} area={page.tab as Area}/>
    case 'admin':return <AdminWorkspace session={session} apiClient={staffApi}/>
    case 'manager':return <ManagerWorkspace session={session} apiClient={staffApi}/>
    case 'operations':return <OperationsWorkspace session={session} apiClient={staffApi}/>
    case 'tech':case 'owner':return <RoleWorkspace technical={page.panel==='tech'} session={session} apiClient={staffApi}/>
    case 'access':return <SignInAccess session={session}/>
    case 'buyer':return page.id==='partnerTracker'?<PartnerTracker/>:<BuyerWorkspace personal={personal} primaryDesk={session.replica?session.primaryDesk:undefined}/>
    default:return null
  }
}
