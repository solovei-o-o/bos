export type SlackStatus={available:boolean;connected:boolean;title?:string;stamp?:string}
export type SlackRoom={id:string;name:string;kind:'direct'|'private'|'group'|'channel';peer?:string;external:boolean;archived:boolean;unread?:number}
export type SlackRooms={rooms:SlackRoom[];next?:string}
export const icons={'+1':'👍',heart:'❤️',eyes:'👀',white_check_mark:'✅',fire:'🔥',tada:'🎉'} as const
export type SlackIcon=keyof typeof icons
export type SlackMessage={ts:string;when:string;author:string;text:string;mine:boolean;files:string[];edited:boolean;responses:number;
  reactions:{name:string;count:number;mine:boolean}[]}
export type SlackThread={room:SlackRoom;messages:SlackMessage[];next?:string;root?:SlackMessage}
export type SlackWrite={ok:boolean;ts?:string;replayed?:boolean}
