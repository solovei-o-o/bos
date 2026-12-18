// Site 154 retired these surfaces. Only a server binding may opt the private
// Workspace bOS build into the unified chat and its authenticated mobile bridge.
// Historical surfaces and generic MCP aliases stay closed in both modes.
type GatewaySettings = {ASTRA_INTERNAL_REVIEW?:string; ASTRA_TEAM_GATEWAY?:string};
export const teamGatewayEnabled = (env?:GatewaySettings) =>
  env?.ASTRA_INTERNAL_REVIEW === '1' || env?.ASTRA_TEAM_GATEWAY === '6.5.0';

const gateway = /^\/(?:mcp|(?:api\/)?dot-connect|api\/(?:team\/(?:assistant|journey|window)|core\/chat(?:\/balance)?))$/;
const removed = /^\/(?:mcp|(?:office|platinum)\/mcp|(?:api\/)?dot-connect|api\/(?:office\/draft|(?:admin\/)?leadgen\/(?:ops\/)?dot|core\/(?:chat|aios|handoffs|symbiotic|owner-decision)|internal\/aios))(?:\/|$)/;

export function noAssistant() {
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
}

export function assistantUnavailable(pathname: string, env?:GatewaySettings): Response | null {
  if (gateway.test(pathname)) return teamGatewayEnabled(env) ? null : noAssistant();
  return removed.test(pathname) || /^\/api\/team\/(?:assistant|journey|window)\//.test(pathname) ? noAssistant() : null;
}
