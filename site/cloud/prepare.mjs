// Assemble the public Cloud launch screen over the verified legacy Mac portal.
// No deployment commands, private tenants, credentials or account lookups.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync,lstatSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {dirname,join,resolve} from 'node:path'
import {makeCollection,collectionName} from './collection.mjs'
import {front,resources} from './front/render.mjs'
import {makeTour} from './orbit/build.mjs'
import {entry as practice,publishCourse} from './first-day/build.mjs'
import {movie,previous,captions,viewer,videoWorker} from './walkthrough.mjs'
import {readKits,localSection,kitCopy} from './kits.mjs'
import {messages} from './messages.mjs'
import {publishGuides,setupPrompt} from './handbook.mjs'
import {portalPage,portalLabels,setupLink} from './portal.mjs'

process.umask(0o077)
assert.equal(process.argv.length,7,'Usage: node site/cloud/prepare.mjs BASE PUBLIC_DIR PREVIEW_PNG NEW_OUT PINS_JSON')
const [base,archives,preview,dest,pins]=process.argv.slice(2).map(p=>resolve(p))
// An open tab may still reference content-addressed assets of the previous release.
const oldFront={
  'x-9709b78dfbe555658be0.css':'9709b78dfbe555658be0366b3f8d9db5a9d9993ad781d8772f748f118ad187ab',
  'x-1eae9fdd801716000f32.js':'1eae9fdd801716000f32ab16f521653236a834c273d98fea681d5c66d8f4625d',
  'x-91e00ebd5197d67e58af.css':'91e00ebd5197d67e58af13b0fff40220bba12adc701757aa52f96b68ab6b4a66',
  'x-cdd5ee928ae3e92992c8.js':'cdd5ee928ae3e92992c83bf53d51e8f8b66d8dfc32ff0f076a2910ea1fac7d6d',
  'x-d68f36d20f2681f1ea2a.css':'d68f36d20f2681f1ea2af7d01ddb8999a9934f8fcd9ce39dda55fa9afb4d7548',
}
const oldTour={
  'scene-e5551e06c1a0.js':'e5551e06c1a010604b3c32d3aa492c407757df58b2379dfcf81574556cdec675',
  'scene-236c27b89a66.js':'236c27b89a662406d5657a827638ff5758f4436f73c0f4f7f699360aeec896d6',
  'scene-b0511b059561.js':'b0511b0595611bfd10bf0dc700c1b5e86de55cccfeab3ecee8236e8a8b2d94f6',
  'scene-d49d458927ed.js':'d49d458927ed343e11ad466bac7da1349b01cb0698469cf4736b9d78ceeb197a',
  'scene-79db430fecae.css':'79db430fecae85ddd9c498e3f24027fc4f46234423b51848b2c9a8f08a958110',
  'scene-8ee607ba2b8d.js':'8ee607ba2b8d01fe7fe2eb9ffd73e01b9a5de377058aaa5c5814f8fbd82f4ae1',
  'scene-ce83e6df762f.css':'ce83e6df762fe00163d00cbfd7783b748868fadbaa29a827e7ac616770a81b0e'
}
const previousChecks={
  'bOS-10.3.1-SHA256SUMS.txt':'1ace1eefeef52f7b234ae9631be2878807db2c7b710de0113731bb22b875c128',
  'Workspace-bOS-10.3.1-server.tar.gz':'3c2f1ade93184e376ad4d604d556bf61f4d2d25d1dfecfed8912493e7f2bd1e3',
  'bOS-10.3.1-agents.json':'047eee1c6fbc696bb0920b8e0f4cd6692ad5964978dc0955c40332c1b886df3f',
  'bOS-10.3.1-agents.sha256':'9ee5ded405935c8db4f8e62595f42fc89953eca51ed99a0d26b36656b874c44a',
  'bOS-10.3.1-codex.tar.gz':'a9d85bc67738051c8b3794f585241984f81394e062791da8bc4e0fb3b8c2889a',
  'bOS-10.3.1-guide.html':'85692283d34b25e5d8871050017a8f95f10d21ac7073bd811f64ef154e97204e',
  'bOS-10.3.1-hermes.tar.gz':'3645e73a0e515f22a079e69febc7b2348d36d3069f5e4c7db6c6e76d485d1c59',
  'bOS-10.3.1-openclaw.tar.gz':'f25d1bb8e18d83108df1ca7d386589f7c3944e35d069391e56e53ca7af649cf7',
  'bOS-10.3.1-packages.zip':'e121ad6ff03d0ea425b25a8917832a35b3fe17e9573afab50ea3d788a8b2690b',
  'bOS-10.3.1-qwencode.tar.gz':'4e0c3f8b4ab9e8b80162ec55e1b32a636e19912b8cee4de78d135c8ec65467e7',
  'bOS-10.3.1.bundle':'73ec8b1dd2794f9db6ab054ac61e283fe60b5759798d3c7edce7e5c6a16d5d9f',
  'bOS-10.3.1.tar.gz':'9e2f8b9e4bff02cecfe213b0eaafe242f5d2a90ab8d2d5933cd1a24a1937067d',
  'bOS-10.3.1-release-key.sha256':'8986a4d191596e2ec629ddfef4275a8644edd6941e73195ef2aea8c337fe5bfd',
  'bOS-10.3.1-server.sha256':'2618b86890fb58f1441a0962c6fb10ccddd97b8255084ba1a61078949ed77dfa',
  'bOS-10.3.0-SHA256SUMS.txt':'fcb851a289ca2b23269d49fb37d8dbb0a0e92397b3d5488166957cc1b048479c',
  'Workspace-bOS-10.3.0-server.tar.gz':'8d2deeaa744113ac6226a543157984c1f6d764588c356ddaa120462820a690ad',
  'bOS-10.3.0-agents.json':'2fe275c7a8a42267480caf89c9050ee40a54700dd15cad261a9bf2b13f43aafd',
  'bOS-10.3.0-agents.sha256':'27afa499ec25434ea3392ec1e4dfb54580234b2e33f58bbf774573de9f322e34',
  'bOS-10.3.0-codex.tar.gz':'d7bbdb17560e4f813053e3505515a1b8d748f14dda055d0049454e150c42f325',
  'bOS-10.3.0-guide.html':'1176b5d6b3d356260a6c1538ff11289745253cec8be8ff4dbcdfd77837d5474f',
  'bOS-10.3.0-hermes.tar.gz':'60493aa2b5868ef6ba4318fcf42f4556b1bc8f1849c53c0c80ea63f4d6f3db60',
  'bOS-10.3.0-openclaw.tar.gz':'7c01b9978d4facbfc0d38993a046e85a2f9830d57beef1054cec6dfcad378a96',
  'bOS-10.3.0-packages.zip':'152874a6e61b8b95e054ac8245dde4a24faf190657c27b08e403385a0d0199e9',
  'bOS-10.3.0-qwencode.tar.gz':'6d73b22b47f2ea5052d0c1bc9df2c8d306cbc4a44145addc59af5ad917015851',
  'bOS-10.3.0.bundle':'436793800d4d3e62ccecc17d08b78e8848a20e223c155a75062bc252dff98cbb',
  'bOS-10.3.0.tar.gz':'85cf3c64cce8cc44ac682f57d2d4cccf24d6016a47bde9997a6134d905d76ac8',
  'bOS-10.3.0-release-key.sha256':'8f5d4fa28ee48f9d522b4d512755d0f9295bfb1e04b795fb3a43c8997ecbc8d3',
  'bOS-10.3.0-server.sha256':'97b37a5270409f1a96a40a7cb31605ceb2b6b8e01497ea5d4d46ad4d53d6b3ce',
  'bOS-10.2.0-SHA256SUMS.txt':'df15f45330354e86f1cfba64584fc0f110297892846cf0ad23bbeb89ce1ead7b',
  'Workspace-bOS-10.2.0-server.tar.gz':'4d333083769179f569968ff9b3728b4b23123e3f7246508bc633202ffc9a6e7c',
  'bOS-10.2.0-agents.json':'1812e71882bf7a4319f9d9392ae1214eb39acdefb5eaf6bbbc905acf4e969151',
  'bOS-10.2.0-agents.sha256':'c59e517e53cba679cd56acf896ffd3c77ee9f8908f92f226668ee47a9a631276',
  'bOS-10.2.0-codex.tar.gz':'738906b39b7f42821987043eb9fa2a3b9795a1463522467a8ff601a4f49e73e1',
  'bOS-10.2.0-guide.html':'637749fd744ffc5519da94c6e8daa33b38c4fb2e034ee751db1191088c48e921',
  'bOS-10.2.0-hermes.tar.gz':'4a3b17b74b0044c579c850987ad0329671482a3ef1b68447aca7684dab9be002',
  'bOS-10.2.0-openclaw.tar.gz':'876c53abe6e58b486718f228ed50a301f628237b4dc44c4f5473da053e6a2a1d',
  'bOS-10.2.0-qwencode.tar.gz':'5c9dd82f0641659508c7266d66f4cb30cd37d8d41eb58398dd94a92dd607bfde',
  'bOS-10.2.0.bundle':'f74de16b8979b10d42d6596f96db58454b250ca507671ff5aee39815e857ef3b',
  'bOS-10.2.0.tar.gz':'66a4f28266b343fca1dc112a9fd2419b61414107cfd4dd70b87ff0f511508932',
  'bOS-10.2.0-release-key.sha256':'00b9c63bdce46e97282f345a8bb0f68ebd141e1dbe9f7c95abfa7b6abea62510',
  'bOS-10.2.0-server.sha256':'9a5e827580d80c6571156d5537eb05e3c803bbc5f2fe24ff89e0943a2e03ea67',
  'Workspace-bOS-10.1.0-server.tar.gz':'8a629dafe4db53cf7ee646a95ce6a4c4e9d626a032bd7437c587c7e97836e115',
  'bOS-10.1.0-SHA256SUMS.txt':'854d804ae458132e3bbd6fde04175f924943cd4346f200c7192224ee47aedebc',
  'bOS-10.1.0-agents.json':'0eab85ddef5248390f478cc715ffd61770ea9926e566f9059ce68dfa121a6c8d',
  'bOS-10.1.0-agents.sha256':'61dee7462cd1571e894a9ebb4b112b4faa153cdc64ea359ecd0fc0db2a661c7e',
  'bOS-10.1.0-codex.tar.gz':'3991265d9628dea23aade620e32a17039aa5102e91bb2d2ab52bab5983661b63',
  'bOS-10.1.0-guide.html':'5f864458c0202c9588041ea7f46250bd3cf52db6e288d0b0960df39018309ffd',
  'bOS-10.1.0-hermes.tar.gz':'c5b149a62c5f5e0e7a52ad614ca7d173620960e3d6d512cee7c8fca64077606a',
  'bOS-10.1.0-openclaw.tar.gz':'99bdf2fb826e2b203a3a8817b77cea186f287b072cbd07a8a7695763ee827b87',
  'bOS-10.1.0-qwencode.tar.gz':'218b46d4e615f3522a4e0861d42b8004e47efbbe8532354b5ca6e67690595cd9',
  'bOS-10.1.0-release-key.sha256':'84f2d205c3788c21304ba914d0d7b02bfdea6dca4ff99f6f984ae4659c03427e',
  'bOS-10.1.0-server.sha256':'be0a0c819afedae1f746752cf90f8a348a83bad5a337dca2f290a5e7edccf668',
  'bOS-10.1.0.bundle':'d952725d50bedfc99981bcc23df882af34c2bde2dd9eab1f216672d258b70c59',
  'bOS-10.1.0.tar.gz':'ab1da36e6d78fd9bf3ba195d1b7a22f5e3c52a4cf5b37c66a24e621c8fa0b9fe',
  'Workspace-bOS-10.0.0-server.tar.gz':'df47703344c682559b9b1999c94f1709675e33744fa7a716d1b4e294fad0579f',
  'bOS-10.0.0-SHA256SUMS.txt':'750e4b411ed3e94e9e1b17da57e7ef542ce8b032029a01f18bdfff6ee6225f9c',
  'bOS-10.0.0-agents.json':'8a8454ef27f05bed76edcb884a432b7f90e81fb417c7dbbf7989843cb108e3ed',
  'bOS-10.0.0-agents.sha256':'91c1b1b313505764b9b187d656ed6a84fccedcb2cb1b91ed7d9afe6f4d530c15',
  'bOS-10.0.0-codex.tar.gz':'026d059f67e6679fb4e01bfc33d9ed7257cf39612d085cad842c6935973e9da5',
  'bOS-10.0.0-guide.html':'4fcc64b019e75a3b7ab4d7130121519b45bacf54f19d5ded70c40f99e67d7769',
  'bOS-10.0.0-hermes.tar.gz':'8e4e0b48af3e8cb89275eac2da9de4d9cd0dc8c9dae3cccb25373fe0ba0287fd',
  'bOS-10.0.0-openclaw.tar.gz':'48900e008b3faf08479e2aa31ab4eb109d4950213376bce0d2b9c0dc195b617e',
  'bOS-10.0.0-qwencode.tar.gz':'7656472afd142a94acfe642ecd847ee3f0937089c5a5e62e740cba1a37ff2551',
  'bOS-10.0.0-release-key.sha256':'364ef3c954a163ccbbc088bc6a27961be8678f8b65246c271c4299631bbe3ad1',
  'bOS-10.0.0-server.sha256':'78d7ad3abbf650f4f8a9a122d28070d17b523d552158e8001f38b2eaff15792e',
  'bOS-10.0.0.bundle':'a2f52245c6061e3ff2bdbb85c77bc88192b329a606f0a5ea2bb705fc13d2bfca',
  'bOS-10.0.0.tar.gz':'7f4793544e8b96403eda5a7a9c62e4aa24a0043fe7d737a9e38a4355cff201ff',
  'bOS-8.4.1-guide.html':'6416624106d3ee92337922c0fc1dbac78f8bdd8cc9fba5ff9b2d42a0d9ad3d0c',
  'Workspace-bOS-8.4.1-server.tar.gz':'5d28595c95a0f65f4d99fc6c018151630c842dd055095c04dbe7d85cecf1b7cc',
  'bOS-8.4.1-codex.tar.gz':'11da1d8df3d01eb528cedff634dab5478fc92579ff46644708d7bb72861e0ab4',
  'bOS-8.4.1-hermes.tar.gz':'d505ecc3de270e819a64aab339644ce98530a4805b3e25eaf82bbfae6281102c',
  'bOS-8.4.1-openclaw.tar.gz':'b94c017fa81f111e9b6e9291f1b2690bdfc3db2fe569ae96fe1ce25759217ca9',
  'bOS-8.4.1-qwencode.tar.gz':'cf8282c0be58cbd424bdd7dc7978c811dbdd3f64c090800caed66fa29317c0b2',
  'bOS-8.4.1.bundle':'5b9b9dbdb80872acd2bc8e4a65fd414c4a50ab8b75257cbb05c0d00a936599b8',
  'bOS-8.4.1.tar.gz':'cd1d8319df8b0daa608c9ec1dccb6d5a3d3fa163a8dcf394fbdcde86f5dbc33e',
  'bOS-8.4.1-release-key.sha256':'1eb73e187119660c29f17f09d15ffb5dd5944cbac1a9a290eba245da12f300f6',
  'bOS-8.4.1-SHA256SUMS.txt':'02508404d94fb6c83d1b44344a8f462ff6bb3d9fef1705798ad1d9f150d803dc',
  'bOS-8.4.1-agents.sha256':'fff6a4bf2f9c142626181c18afdc90a6f22a6e0c2f9c815d0a36054c053692ad',
  'bOS-8.4.1-server.sha256':'73ac6fbbc2079ae157540ac563420078458e2b720d9eec6c8df5b9f46cb85e55',
  'bOS-8.4.1-agents.json':'76c14f1e6745ab189d9f850f8ef2bc4afe4a6cc7d1ed5073d7c35a2876d7f732',
  'bOS-8.4.0.tar.gz':'d2b7900c85e9c920d763733306575e3ab00d38570cdbf5b598e860872003ccc4',
  'bOS-8.4.0.bundle':'a58f8f85d68495c0b3a102ca6bc987f090f5dd4f36296ed281e89283903ae6ad',
  'Workspace-bOS-8.4.0-server.tar.gz':'76876d7a058b0eefeab32b490f5eee4cf41d1f68f12b321e3c2a4ad841be2c1f',
  'bOS-8.4.0-codex.tar.gz':'5e4b3be906f771670188063098583bb519c5ce9ddc6acd76d4c6653fda9e8431',
  'bOS-8.4.0-hermes.tar.gz':'8f9e9506f9fc1bc89d433ab3e7b03be99378904fede2df3b42accd1b71be09bf',
  'bOS-8.4.0-openclaw.tar.gz':'2438ebaec5d5f11c7ba55e539d627e88618afd2b053f64726aa9b046217d4936',
  'bOS-8.4.0-qwencode.tar.gz':'2db231433dbabeb01bf52db21956d12b5c3a85d95d6f59197051dc63bdb5ddf2',
  'bOS-8.4.0-release-key.sha256':'b948ac04b143959d02670c4d4df853d52922218b2451a75870fc274fe8ac4c7f',
  'bOS-8.4.0-SHA256SUMS.txt':'2cecc1dfee73a42c6c3bb2932d4cc38f261423c3e29d87c1efdf55c7b01b12f2',
  'bOS-8.4.0-agents.sha256':'cb0fe36efdfc3380a7e2afbe3af70152de679aec810ee7215c1b23c99212e0ea',
  'bOS-8.4.0-server.sha256':'8e50c7f80a79e03b55a4de148e864f90d6f08cc83fd45ab11fe6bd18f885d8b9',
  'bOS-8.4.0-agents.json':'180f793d03413fa5ec1f33955078dc7e727048828117f0308ac20ea121095b53',
  'bOS-8.3.0.tar.gz':'b9b9e6e83d8ccefff0e0267731911535aae7c210183999eca16386bb07b48230',
  'bOS-8.3.0.bundle':'a3d3a5d06b0e0b2b9c7813f68469207d1381cc279b93bef4eee77400766b3f44',
  'bOS-8.2.0.tar.gz':'4a2f132f074dbe81ea4a9809e55cbcfd7ac11f2211ff8de88f1db4fc362d1e02',
  'bOS-8.2.0.bundle':'419f8d76d29618f29df92e5431367c9799409ff610dc9389f098dc33301a6f56',
  'bOS-8.1.1.bundle':'f3ca82f29755edab85dcdce12e224bb0f8e82215ae4fe499878586d9c1ca57bc',
  'bOS-8.1.1.tar.gz':'31cadcd1ac50b9775f108736623eda50ac6842d27fecc3c11782bab4cbddd7b8'
}
// The new archives contain this source file. Bind them to an independently
// reviewed release manifest rather than embedding a circular hash.
const {checks,previewHash,inventory,kits:kitPins}=JSON.parse(readFileSync(pins,'utf8'))
assert.deepEqual(Object.keys(checks).sort(),['bOS-10.4.0.bundle','bOS-10.4.0.tar.gz'])
for(const digest of [inventory,previewHash,...Object.values(checks)])
 assert.match(digest,/^[0-9a-f]{64}$/)
const js=readFileSync(new URL('./launch.js',import.meta.url),'utf8').replace(/\n$/,'')
const css=readFileSync(new URL('./launch.css',import.meta.url),'utf8')
const langPath=lang=>lang==='uk'?'/':'/'+lang+'/'
const link=lang=>langPath(lang)+'cloud/'
const languages=Object.keys(messages)
const cube='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10"/></svg>'
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const sha=name=>createHash('sha256').update(readFileSync(name)).digest('hex')
const write=(file,s)=>{mkdirSync(dirname(file),{recursive:true});writeFileSync(file,s)}
const text=p=>readFileSync(p,'utf8')
function display(lang,downloads){
 const t=messages[lang],local=kitCopy[lang],root=langPath(lang),path=link(lang),rtl=lang==='he'
 const change=languages.map(l=>'<a href="'+link(l)+'" lang="'+l+'" hreflang="'+l+'"'+(l===lang?' aria-current="page"':'')+'>'+l.toUpperCase()+'</a>').join('')
 const {cmd,value}=setupPrompt(lang,downloads[1])
 const href='codex://new?prompt='+encodeURIComponent(value)
 return '<!doctype html>\n<html lang="'+lang+'" dir="'+(rtl?'rtl':'ltr')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0e1018">'+
 '<title>bOS Cloud 10.4.0 · '+t[1]+' '+t[2]+'</title><meta name="description" content="'+escape(t[3])+'"><link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="canonical" href="https://b10s.click'+path+'">'+
 languages.map(l=>'<link rel="alternate" hreflang="'+l+'" href="https://b10s.click'+link(l)+'">').join('')+
 '<link rel="stylesheet" href="/cloud/launch.css"><script defer src="/cloud/launch.js"></script></head><body>'+
 '<header><a class="brand" href="'+root+'" aria-label="bOS · '+t[27]+'"><img src="/logo.svg" alt="" width="34" height="34"><bdi>bOS</bdi><span>Cloud</span></a><nav dir="ltr" aria-label="Language">'+change+'</nav></header>'+
 '<main><div class="hero"><section class="intro"><strong class="stamp" dir="ltr"><i></i> bOS CLOUD &nbsp; / &nbsp; 10.4.0</strong>'+
 '<h1>'+t[1]+' <em>'+t[2]+'</em></h1><p>'+t[3]+'</p><div class="actions"><a class="btn x-install" href="'+setupLink(lang)+'">'+escape(portalLabels[lang].local)+' ↗</a><a class="secondary enter" href="'+path+'orbit/">'+cube+t[32]+'</a></div>'+
 '<small class="cloud-more"><a class="code-link" href="#local">'+escape(local.tab)+' ↓</a> <a class="code-link" href="#start">'+t[4]+' ↓</a> <a class="code-link" href="#files">'+t[5]+' ↓</a></small><small>'+escape(local.employee)+' <a class="code-link" href="'+practice(lang).path+'">'+escape(practice(lang).name)+' ↗</a></small></section>'+
 viewer(lang,t)+'</div>'+localSection(lang,kits,portalLabels[lang])+
 '<section id="start"><div class="heading"><div><strong>'+t[10]+'</strong><h2>'+t[11]+'</h2></div><p>'+t[31]+'</p></div>'+
 '<ol>'+[12,14,16].map((i,j)=>'<li><span dir="ltr">0'+(j+1)+'</span><h3>'+t[i]+'</h3><p>'+t[i+1]+'</p></li>').join('')+'</ol>'+
 '<section class="prompt"><label for="prompt" dir="ltr">Codex <span> / </span> $bos-launch</label><textarea rows="6" readonly id="prompt" spellcheck="false">'+escape(value)+'</textarea><div class="actions">'+
 '<button type="button" class="btn" aria-controls="prompt" id="copy" data-success="'+escape(t[19])+'" data-fallback="'+escape(t[20])+'" hidden>'+t[18]+'</button><a class="secondary" href="'+href+'">'+t[21]+' ↗</a><output role="status"></output></div></section></section>'+
 '<section id="files"><div class="heading"><h2>'+t[22]+'</h2><p>'+t[23]+'</p></div><div class="downloads">'+downloads.slice().reverse().map(({file,hash,size},j)=>'<article><small>'+t[25-j]+' · <bdi>'+size+' MB</bdi></small><a class="file" href="/cloud/files/'+file+'" download><bdi>'+file+'</bdi> <span>↓</span></a><code dir="ltr">SHA-256 &nbsp;'+hash+'</code></article>').join('')+'</div>'+
 '<div class="note"><p>'+t[29]+'</p><a dir="ltr" href="/cloud/files/SHA256SUMS.txt">SHA256SUMS.txt ↗</a></div><code class="clone" dir="ltr">'+cmd+'</code><p class="policy">'+t[28]+'</p></section>'+
 '</main><footer><a class="brand" href="'+root+'"><bdi>bOS</bdi></a><span dir="ltr">Cloud 10.4.0 · Apache-2.0</span><a href="'+root+'install/">'+t[26]+' ↗</a></footer></body></html>\n'
}
// The original release is an input, never a deployment target. Pin the
// verifier and verify the distribution before it becomes part of a new tree.
assert(![base,archives,preview].some(p=>dest===p||dest.startsWith(p+'/')))
assert.equal(sha(join(base,'verify.mjs')),'e35c6cbba3b62c31cf23c7c11967beeb9d2147f7aee4c19c8d0fc975dd86b545')
assert.equal(sha(join(base,'receipt.json')),'01f147b39f1bcba8f4dfb903e7fe54bb7dfba81aef3e19a6ba8b1170d304b823')
execFileSync(process.execPath,[join(base,'verify.mjs'),'files'],{stdio:'inherit'})
const pub=join(dest,'public')
assert(!existsSync(dest),'Output must be new')
for(const part of ['src','public','edge','catalog.mjs','verify.mjs','wrangler.jsonc','receipt.json'])cpSync(join(base,part),join(dest,part),{recursive:true})
const legacy=join(dirname(preview),'legacy')
for(const [name,digest] of Object.entries(oldFront)){
 const file=join(legacy,name)
 assert(lstatSync(file).isFile()&&sha(file)===digest)
 write(join(pub,'cloud',name),readFileSync(file))
}
for(const [file,digest] of Object.entries(previousChecks)){
 const p=join(legacy,file)
 assert(lstatSync(p).isFile()&&sha(p)===digest)
 write(join(pub,'cloud/files',file),readFileSync(p))
}
for(const clip of previous){
 const prior=join(legacy,clip.file)
 assert(lstatSync(prior).isFile()&&sha(prior)===clip.digest)
 write(join(pub,clip.path),readFileSync(prior))
}
// Keep old immutable URLs available to older open tabs during rollout.
for(const [file,digest] of Object.entries(oldTour)){
 const p=join(legacy,file)
 assert(lstatSync(p).isFile()&&sha(p)===digest)
 write(join(pub,'cloud/orbit',file),readFileSync(p))
}
const kits=readKits(join(archives,'kits'),kitPins,(file,data)=>write(join(pub,'cloud/files',file),data))
const manifest=[]
for(const file of ['bOS-10.4.0.tar.gz','bOS-10.4.0.bundle']){
 const p=join(archives,file),expected=checks[file]
 assert.equal(sha(p),expected);assert(lstatSync(p).isFile())
 if(file.endsWith('.bundle')){
   // A bare "git clone" on a new profile must check out the template,
   // including when the account's default branch is called master.
   const refs=execFileSync('git',['bundle','list-heads',p],{encoding:'utf8'}).trim().split('\n')
   const head=refs.find(r=>r.endsWith(' refs/heads/main'))?.split(' ')[0]
   assert.match(head??'',/^[a-f0-9]{40}$/)
   assert.deepEqual(refs.sort(),[head+' HEAD',head+' refs/heads/main'].sort())
 }
 const hash=sha(p),size=(lstatSync(p).size/1e6).toFixed(1)
 manifest.push({file,hash,size})
 write(join(pub,'cloud/files',file),readFileSync(p))
}
assert(lstatSync(preview).isFile());assert.equal(sha(preview),previewHash)
write(join(pub,'cloud/preview.png'),readFileSync(preview))
write(join(pub,'cloud/office-x.webp'),readFileSync(new URL('../install/public/office-x.webp',import.meta.url)))
const clip=join(dirname(preview),movie.file)
assert(lstatSync(clip).isFile()&&lstatSync(clip).size===movie.size&&sha(clip)===movie.digest,'Wrong test clip')
write(join(pub,movie.path),readFileSync(clip))
publishCourse(pub,makeTour(pub,movie.path))
for(const l of languages)write(join(pub,'cloud/'+l+'.vtt'),captions(l))
const collection=join(pub,'cloud/files',collectionName)
write(collection,makeCollection())
write(join(pub,'cloud/files/SHA256SUMS.txt'),sha(collection)+'  '+collectionName+'\n'+manifest.map(o=>o.hash+'  '+o.file+'\n').join('')+Object.entries(kitPins).sort(([a],[b])=>a<b?-1:1).map(([file,hash])=>hash+'  '+file+'\n').join(''))
write(join(pub,'cloud/launch.css'),css)
write(join(pub,'cloud/launch.js'),js)
write(join(pub,'cloud/link.css'),text(new URL('link.css',import.meta.url)))
write(join(pub,'cloud/link.js'),text(new URL('link.js',import.meta.url)).replace('__PORTAL_LABELS__',()=>JSON.stringify(portalLabels)))
const {edited:guideUpdates,created:guidePages}=publishGuides(pub,languages,langPath,write,kits.pin,manifest[1])
for(const resource of resources)write(join(pub,resource.path),resource.data)
for(const lang of languages){
 const dest=link(lang),base=langPath(lang)
 for(const page of ['index.html','install/index.html']){
  const path=join(pub,base,page)
  const setup=page==='install/index.html'
  if(setup){
   // Keep the Mac, Codex and previous download flow under one archival URL.
   const mac=portalPage(text(path),page,lang,kits,cube)
    .replaceAll(/https:\/\/b10s\.click\/((?:en\/|ru\/|he\/)?)install\/(?=["'])/g,'https://b10s.click/$1cloud/mac/')
    .replace(/href="\/((?:en\/|ru\/|he\/)?)install\/"/g,'href="/$1cloud/mac/"')
   write(join(pub,dest,'mac/index.html'),mac)
  }
  write(path,front(lang,setup))
 }
 write(join(pub,dest,'index.html'),display(lang,manifest))
}
const sm=join(pub,'sitemap.xml')
write(sm,text(sm).replace('</urlset>',[...languages.flatMap(l=>['','orbit/','first-day/','mac/'].map(s=>link(l)+s)),...[...guidePages].map(p=>'/'+p.slice(0,-10))].map(s=>'<url><loc>https://b10s.click'+s+'</loc></url>\n').join('')+'</urlset>'))
const wp=join(dest,'edge/worker.mjs'),pattern="const download=file.startsWith('/download/')"
assert(text(wp).includes(pattern))
const extension="suffix==='gz'?'application/gzip'"
assert(text(wp).includes(extension))
write(wp,videoWorker(text(wp)).replace(pattern,pattern+"||file.startsWith('/cloud/files/')")
  .replace(extension,"suffix==='zip'?'application/zip':"+extension))
const config=join(dest,'src/index.mjs')
const orig=text(config).trimEnd()
const pre=orig.split('export default distribution(')[0]+'export default distribution('
const cfg=JSON.parse(orig.slice(pre.length,-1))
assert.equal(cfg.origin,'https://b10s.click')
const list=[],h=createHash('sha256')
const edited=[]
for(const rel of readdirSync(pub,{recursive:true}).sort()){
 const p=join(pub,rel),s=lstatSync(p)
 if(s.isDirectory())continue
 assert(s.size<=25*1024*1024&&s.isFile()&&/^[a-zA-Z0-9+_./-]+$/.test(rel),rel)
 const hash=sha(p)
 if(cfg.files.includes('/'+rel)){
  if(sha(join(base,'public',rel))!==hash)edited.push(rel)
 }else assert(guidePages.has(rel)||/^(?:en\/|ru\/|he\/)?cloud\//.test(rel))
 list.push('/'+rel);h.update(rel+'\0'+hash+'\n')
}
assert.equal(edited.length,9+guideUpdates.size)
assert(edited.every(p=>guideUpdates.has(p)||p==='sitemap.xml'||/^(?:en\/|ru\/|he\/)?(?:install\/)?index.html$/.test(p)))
for(const f of cfg.files)assert(list.includes(f))
cfg.files=list
write(config,pre+JSON.stringify(cfg)+')\n')
const receipt=JSON.parse(text(join(dest,'receipt.json')))
receipt.objects=list.length
receipt.inventory=h.digest('hex')
// This tool reproduces the exact reviewed cut. Any different inputs need
// an intentional release and a new fingerprint.
assert.equal(receipt.inventory,inventory)
write(join(dest,'receipt.json'),JSON.stringify(receipt,null,2)+'\n')
const path=join(dest,'verify.mjs'),verify=text(path),cut=verify.indexOf('\n}\n')+2
const check=JSON.parse(verify.slice('const checked='.length,cut))
assert.equal(receipt.pin,check.receipt.pin)
check.receipt=receipt
for(const p of Object.keys(check.files))check.files[p]=sha(join(dest,p))
write(path,'const checked='+JSON.stringify(check,null,2)+verify.slice(cut))
execFileSync(process.execPath,[path,'files'],{stdio:'inherit'})
console.log(JSON.stringify({objects:list.length,edited:edited.length,downloads:manifest.map(m=>m.size),archive:receipt.inventory}))
