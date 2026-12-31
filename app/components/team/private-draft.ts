'use client'
import {createContext} from 'react'

// A one-use offer stays in this authenticated React tree only. It is not a
// send, never travels in a URL and never replaces a draft in progress.
export const PrivateDraft=createContext<{text?:string;offer:(prompt:string)=>boolean;clear:()=>void}|null>(null)
