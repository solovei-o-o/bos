import {zapMappings,type ZapSettings} from '../lib/buyer-zapier.ts';

// Keep the template independent of bundler variable renaming. Insert only JSON values, never executable fragments.
const javascript=String.raw`// Code by Zapier / Run Javascript. Map fields from Facebook Lead Ads in Input Data.
const cfg = <CONFIG>;
const get = key => String(inputData[key] ?? '').trim();
const formId = get('facebook_form_id');
if (formId !== cfg.formId) throw new Error('Wrong Form ID. Map facebook_form_id to Form ID from step 1. Expected ' + cfg.formId + '.');
const sourceKey = get('crm_source_key');
if (!/^cdk_[a-f0-9]{64}$/i.test(sourceKey)) throw new Error('Check crm_source_key in Input Data for this desk.');
const firstName = get(cfg.fullName ? 'full_name' : 'fname');
const lastName = cfg.fullName || !cfg.lastName ? '' : get('lname');
const phone = get('phone').replace(/^p:/i, '').trim();
const email = cfg.email ? get('email') : '';
const sample = [firstName,lastName,phone,email].some(v => /test\s+lead\s*:\s*dummy\s+data|dummy\s+data\s+for/i.test(v));
const fields = cfg.fields.filter(k => get(k) !== '');
const missing = cfg.required.filter(k => !fields.includes(k));
const data = {zapierConnection: cfg.id, config: cfg.version, facebookFormId: formId};
const id = get('facebook_lead_id');
if (sample || get('mode') === 'test') {
  Object.assign(data, {test: true, fields});
} else {
  if (get('mode') !== 'live') throw new Error('Set mode to live for real events. Test with a dummy sample first.');
  if (!/^\d{1,80}$/.test(id)) throw new Error('Map facebook_lead_id to the Lead ID from step 1.');
  if (!firstName || !phone) throw new Error('Check the name and phone inputs in step 2.');
  const questionnaire = cfg.questions.map((question,i) => {
    const raw = inputData['q' + (i + 1)];
    const answers = (Array.isArray(raw) ? raw : [raw]).map(v => String(v ?? '').trim()).filter(Boolean);
    return {question, answers};
  });
  Object.assign(data, {
    test:false, reviewOnly:true, externalId:'fb-' + id, submissionId:'fb-live-' + id,
    firstName,lastName,phone, ...(email ? {email} : {}),
    ...(cfg.zip ? {zip:get('zip')} : {}), ...(cfg.address ? {address:get('address')} : {}),
    ...(cfg.attribution ? {campaign:get('utm_campaign'), creative:get('creative')} : {}),
    ...(questionnaire.length ? {questionnaire} : {})
  });
}
const r = await fetch(cfg.endpoint, {
  method:'POST', redirect:'error',
  headers:{'Content-Type':'application/json', Authorization:'Bearer ' + sourceKey},
  body:JSON.stringify(data)
});
const receipt = await r.json().catch(() => null);
if (!r.ok) {
  const hint = {invalid_source_key:'Check the private source key.', zapier_source:'Use the key for this desk and source.',
    zapier_changed:'Copy the latest code in CRM.', zapier_pending:'Wait for route approval in CRM.',
    zapier_paused:'Check access to this source in CRM.', external_id_conflict:'The same Lead ID already has a different submission.',
    invalid_lead:'Check the field mapping.'};
  throw new Error('CRM HTTP ' + r.status + ' — ' + (hint[receipt?.code] || 'Check the connection in CRM.'));
}
if (data.test) {
  if (receipt?.test !== true || !receipt.receiptId) throw new Error('No CRM test receipt.');
  return {test:true, crm_test_id:receipt.receiptId, facebook_form_id:formId, missing_inputs:missing.join(', '), live_lead_created:false};
}
const lead = receipt?.lead;
if (!lead?.id || lead.isTest !== false || lead.projectId !== cfg.project || lead.sourceId !== cfg.source ||
    typeof receipt.replayed !== 'boolean') throw new Error('Unexpected CRM receipt. Check the desk.');
return {crm_lead_id:lead.id, crm_project_id:lead.projectId, crm_source_id:lead.sourceId,
  facebook_form_id:formId, quality:lead.qualityStatus, test:false, replayed:receipt.replayed, missing_inputs:missing.join(', ')};`;

export function makeZapCode(endpoint:string,check:{id:string;config:number;formId:string;projectId:string;intakeId:string;settings:ZapSettings}) {
  const mapped=zapMappings(check.settings);
  const config={endpoint,id:check.id,version:check.config,formId:check.formId,project:check.projectId,source:check.intakeId,
    ...check.settings,fields:mapped.map(m=>m.name),required:mapped.filter(m=>!m.optional).map(m=>m.name)};
  return javascript.replace('<CONFIG>',()=>JSON.stringify(config,null,2));
}
