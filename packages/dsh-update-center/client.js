window.__ModuleLoader__.load({
  id: 'dsh-update-center',
  factory(require) {
    const React = require('react')
    const { createElement: h, useState, useEffect, useRef, useCallback } = React
    const id = 'dsh-update-center'
    const messages = {
      nav:['插件更新','Plugin updates'], check:['检查更新','Check for updates'], all:['全部更新','Update all'],
      idle:['尚未检查','Not checked'], current:['已是最新','Up to date'], available:['可更新','Update available'],
      checking:['正在检查…','Checking…'], downloading:['下载中','Downloading'], installing:['正在安装…','Installing…'],
      downloaded:['已预下载','Downloaded'], installed:['已更新','Updated'], restart:['重启后生效','Restart required'],
      hot:['已热更新','Updated live'], hotRestore:['已热回退','Restored live'],
      'no-hmr':['当前配置仅在启动时加载插件。','This profile loads plugins at startup.'],
      'package-moved':['插件加载路径已变更，重启后将使用新路径。','Restart to load the new package path.'],
      'host-module':['更新涉及 DSH 正在使用的宿主模块。','DSH is using a changed host module.'],
      'unmanaged-plugin':['更新涉及 DSH 不能热重载的插件。','A running plugin cannot be reloaded live.'],
      'module-comparison':['DSH 未能核对运行中的模块与新文件。','DSH could not compare loaded modules to the new files.'],
      ENOENT:['找不到本地安装包，请重新预下载。','Local archive missing. Download again.'],
      restored:['已回退','Restored'], rollback:['回退到','Restore'], review:['切换插件','Switch plugin'],
      update:['更新','Update'], retry:['重试','Retry'], install:['立即安装','Install now'],
      confirm:['确认','Confirm'], cancel:['取消','Cancel'], details:['版本详情','Version details'],
      download:['预下载','Download'], downloadAll:['全部预下载','Download all'],
      resume:['继续下载','Resume download'], release:['查看发布页 ↗','View release ↗'],
      cachedInstall:['用预下载包安装','Install downloaded package'],
      switchSource:['将从 Git 索引切换到本地包，后续按发布包更新。','This switches the source from Git to local release packages for future updates.'],
      gitUpdate:['从 Git 更新','Update from Git'],
      prefetch:['检查到更新时预下载','Download updates when found'],
      diagnose:['网络诊断','Network diagnostics'], testing:['正在检测…','Testing…'], log:['连接记录','Connection log'],
      empty:['当前配置没有安装可管理的 MindCastle 插件。','No supported MindCastle plugins in this profile.'],
      disconnected:['暂时无法连接更新服务。','Cannot connect to the update service.'],
      ownerOnly:['仅 DSH 所有者可以管理更新。','Only the DSH owner can manage updates.'],
      profile:['无法读取当前配置。','Cannot read this profile.'],busy:['正在处理其他操作。','Another action is running.'],
      noManager:['宿主没有提供安装服务。','Host installer unavailable.'],
      changed:['安装记录已变化，请重新检查。','Installation changed. Check again.'],
      checkFirst:['请重新检查更新。','Check for updates first.'],
      checksum:['文件摘要不符，请重新下载。','Checksum mismatch. Download again.'],
      backupFailed:['无法保存旧包，请检查文件权限。','Could not preserve the previous package.'],
      wrongPackage:['安装包名称或版本不符。','Package name or version mismatch.'],
      downloadFailed:['未能下载，请检查网络。','Download failed. Check your network.'],
      timeout:['连接超时，请检查代理。','Connection timed out. Check the proxy.'],
      installFailed:['安装未完成，请查看 DSH 插件操作记录。','Installation failed. Check the DSH plugin logs.'],
      badIndex:['索引与安装清单不匹配。','Index and package metadata differ.'],
      invalidRelease:['未找到有效的正式版。','Invalid release.'],invalidAsset:['发布附件或摘要不完整。','Missing asset or checksum.'],
      incomplete:['下载中断，可以继续。','Download interrupted. Resume to continue.'],
      unavailable:['无法保存设置','Cannot save preference'], unmanaged:['保留开发目录或其他来源','External source left unchanged'],
      incompleteProfile:['找不到已安装插件的有效清单。','Invalid installed package.'],
      conflict:['旧版仍在启用，请先停用旧版。','Disable the old plugin first.'],
      inactiveNew:['新包已安装并停用。要重新切换，请在插件页先停旧包，再启用新包。','New package disabled. Switch from the old package in Plugins.'],
      inactiveLegacy:['旧包已停用。如需使用新版，请在插件页安装新包。','Legacy package disabled. Install its successor from Plugins.'],
      major:['工作台 2.x 调整了工具名，请核对脚本和工具白名单。','Workbench 2.x changes tool names. Check scripts and allowlists.'],
      gitConnection:['DSH 无法连接安装源，请检查 Git 和 pnpm 的代理设置。','DSH cannot connect to the source. Check Git and pnpm proxy settings.'],
      registry:['DSH 无法从依赖仓库完成安装，请检查 pnpm 网络设置。','Check the pnpm registry connection.'],
      incompatible:['此版本与当前 DSH 不兼容。','Incompatible with this DSH version.'],
      reverted:['未能更新，已恢复上一版。','Update failed. Previous version restored.'],
      restoreFailed:['未能恢复，请在插件管理器核对安装状态。','Restore failed. Check the installed version.'],
      pauseFirst:['需要先停用旧版并重启。','Disable the old plugin and restart first.'],
      rateLimit:['GitHub 限流，请稍后重试。','GitHub rate limit reached. Try again later.'],
      git:['Git 索引','Git index'], file:['本地包','Local package'], external:['其他来源','External source'],
      off:['已停用','Disabled'], gitNote:['常规更新和批量更新保留 Git 来源。预下载另存同版本的正式发布包。','Regular and bulk updates keep the Git source. Download saves a separate release archive of the same version.'],
      missing:['原安装包已丢失，无法从这里回退。','Original package missing. Rollback unavailable.'],
      caution:['请先结束 ACP 对话。更新期间 AAA 会短暂停用。','Finish ACP chats first. AAA will pause during this update.'],
      legacy:['保留旧包并停用它，再安装新包。','Keep the old package disabled and install the new one.'],
      longNote:['请先结束续航任务，自定义设置需要迁到 longturn。','Finish active tasks first. Move custom settings to longturn.'],
      auto:['打开此页时检查更新','Check when opening this page'],
      last:['上次检查','Last checked'], total:['个插件','plugins'], count:['项可更新','updates available'],
      held:['需单独确认','Review individually'],restoreAsk:['确认回退到','Restore version'],
      oldStill:['新版会停用，旧版会恢复原启用状态。','Disable the new plugin and restore the old selection.'],
      'dsh-session-workbench':['会话工作台','Session Workbench'], 'dsh-inkmotion':['InkMotion','InkMotion'],
      'dsh-acp-bridge':['AAA · ACP 接入','AAA · ACP'], 'dsh-longturn':['续航 · LongTurn','LongTurn'],
      'stop-that-shit-dsh':['Stop That Shit','Stop That Shit'], 'dsh-sse-agent':['SSE Agent','SSE Agent'],
    }
    const dictionary = Object.fromEntries(['zh','en'].map((l,i)=>[l,Object.fromEntries(Object.entries(messages).map(([k,v])=>[k,v[i]]))]))
    const shapes = {
      refresh:'M20 10A8 8 0 1 0 19 16M20 4v6h-6',
      center:'M20 9A8.5 8.5 0 1 0 20 16M20 4v5h-5M12 8v8m-3-3 3 3 3-3',
      network:'M2 9q10-9 20 0M5.5 13q6.5-6 13 0M9 17q3-3 6 0M12 20h.01',
      arrow:'m6 9 6 6 6-6', check:'m5 12 4 4L19 6',
      'dsh-inkmotion':'m5 16 11-11 3 3L8 19l-4 1 1-4M14 7l3 3M3 5h5M5.5 2.5v5',
      'dsh-session-workbench':'M4 4h16v13H9l-5 3V4Zm5 0v12m3-7h5m-5 4h3',
      'dsh-acp-bridge':'M4 8h16M4 16h16M7 5 4 8l3 3m10 2 3 3-3 3',
      'dsh-longturn':'M12 12C1-4-2 28 12 12S26 28 12 12Z',
      'stop-that-shit-dsh':'m12 3 8 3v6q0 5-8 9-8-4-8-9V6l8-3ZM8 12h8',
      'dsh-sse-agent':'M2 12h4l3-7 5 14 3-7h5',
    }
    function icon(k,size=16) {
      return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,
        strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:shapes[k]}))
    }
    const css = `
.mc-up {--a:var(--dsw-alias-state-business-primary,#5265df);--fg:var(--dsw-alias-label-primary);--muted:var(--dsw-alias-label-secondary);--line:var(--dsw-alias-border-l2);--soft:color-mix(in srgb,var(--a) 8%,transparent);color:var(--fg);font:14px/1.5 var(--dsw-font-family,sans-serif);container-type:inline-size;max-width:780px;margin:auto}
.mc-up * {box-sizing:border-box}
.mc-up h2 {margin:0;font-size:20px;font-weight:620;line-height:1.45;letter-spacing:-.025em}
.mc-up .line,.mc-up button,.mc-up .meta,.mc-up .control {display:flex;align-items:center;gap:8px}
.mc-up .line {justify-content:space-between}
.mc-up button {justify-content:center;min-height:32px;border:1px solid var(--line);border-radius:9px;background:transparent;color:inherit;cursor:pointer;padding:4px 11px;font:inherit;font-size:13px;white-space:nowrap}
.mc-up button:hover:enabled {background:var(--soft);border-color:color-mix(in srgb,var(--a) 42%,transparent)}
.mc-up button.solid {background:var(--a);color:#fff;border-color:transparent;font-weight:550}
.mc-up button.solid:hover:enabled {background:color-mix(in srgb,var(--a) 90%,black)}
.mc-up button:disabled {opacity:.52;cursor:default}
.mc-up :focus-visible {outline:2px solid var(--a);outline-offset:3px}
.mc-up .meta,.mc-up small {color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums;flex-wrap:wrap;gap:5px}
.mc-up .meta em {font-weight:560;font-style:normal;color:var(--a)}
.mc-up .bar {margin:3px 0 20px;gap:14px;flex-wrap:wrap}
.mc-up .list {border-block:1px solid var(--line)}
.mc-up article+article {border-top:1px solid var(--line)}
.mc-up .row {padding:15px 0;gap:12px;display:flex;align-items:center}
.mc-up .badge {width:37px;height:37px;border-radius:11px;color:var(--a);background:var(--soft);display:grid;place-items:center;flex:none}
.mc-up .identity {flex:1;min-width:0;overflow-wrap:anywhere}
.mc-up strong {font-weight:570}
.mc-up .control {flex-wrap:wrap;justify-content:flex-end;gap:6px}
.mc-up .action {color:var(--a);background:var(--soft);border-color:transparent;font-weight:550}
.mc-up .tiny {padding:4px 6px;border-color:transparent;color:var(--muted)}
.mc-up [aria-expanded=true] svg {transform:rotate(180deg)}
.mc-up .ok {color:var(--dsw-alias-state-success-primary,#21926e)}
.mc-up [role=alert] {color:var(--dsw-alias-state-error-primary,#cc5639);font-size:13px;margin:0 0 12px;overflow-wrap:anywhere}
.mc-up .more {background:var(--dsw-alias-bg-module-platform,var(--soft));border-radius:12px;padding:13px 14px;margin:0 0 14px;display:grid;gap:9px;font-size:13px}
.mc-up pre {white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow:auto;font:12px/1.65 ui-monospace,monospace;margin:0}
.mc-up a {color:var(--a);text-decoration:none}
.mc-up a:hover {text-decoration:underline}
.mc-up .notes {max-height:140px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
.mc-up .foot {flex-wrap:wrap;margin:13px 0 10px;gap:10px}
.mc-up .prefs {display:flex;gap:7px 16px;flex-wrap:wrap}
.mc-up .meta .ready {color:var(--dsw-alias-label-secondary);white-space:nowrap}
.mc-up .bar .control {margin-left:auto}
.mc-up label {display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;color:var(--muted)}
.mc-up input {accent-color:var(--a);width:15px;height:15px;margin:0}
.mc-up progress {width:100%;height:6px;accent-color:var(--a);display:block;margin:0 0 14px}
.mc-up summary {cursor:pointer;font-weight:550;margin-bottom:6px}
.mc-up .empty {padding:30px 12px;color:var(--muted);text-align:center}
@container (max-width:480px) {
.mc-up .bar {margin-bottom:14px}
.mc-up .row {gap:8px;flex-wrap:wrap}
.mc-up .control {gap:4px}
.mc-up .badge {width:30px;height:30px;border-radius:9px}
.mc-up .identity {flex-basis:125px}
.mc-up .control {margin-left:auto}
.mc-up button {min-height:34px;padding:4px 8px}
.mc-up .tiny {padding:4px}
.mc-up .more .line {flex-wrap:wrap}
}
`
    return {
      inject:['slots','locale','connection'],
      apply(ctx) {
        ctx.effect(()=>ctx.locale.register(id,dictionary))
        const t = ctx.locale.bind(id)
        const text = key => Object.hasOwn(messages,key) ? t(key) : key
        function Panel() {
          const [data,setData] = useState({rows:[]})
          const [error,setError] = useState('')
          const [pending,setPending] = useState(false)
          const [open,setOpen] = useState('')
          const [confirm,setConfirm] = useState('')
          const [logs,setLogs] = useState(false)
          const [auto,setAuto] = useState(()=>{ try { return localStorage.getItem(id+'.auto')==='1' } catch { return false } })
          const [prefetch,setPrefetch] = useState(()=>{ try { return localStorage.getItem(id+'.prefetch')==='1' } catch { return false } })
          const wantDownloads = useRef(prefetch)
          const serial = useRef(0)
          const run = useCallback(async(action,row)=>{
            const token = ++serial.current
            if(action!=='status') setPending(true)
            try {
              const payload = row ? {name:row.name,current:row.current,target:action==='rollback'?row.previous:row.latest} : {}
              if(action==='check') payload.prefetch=wantDownloads.current
              const result = await ctx.connection.rpc.call('/mindcastle-updates',action,payload)
              if(token!==serial.current) return
              if(!result.ok) { setError(result.error.code); return }
              setData(result.value)
              setError('')
              return result.value
            } catch { if(token===serial.current) setError('disconnected') }
            finally { if(token===serial.current) setPending(false) }
          },[])
          useEffect(()=>{
            let alive=true
            run('status').then(s=>{
              if(alive && auto && s && !s.running && s.rows.some(r=>r.state==='idle'||Date.now()-r.checked>300000)) run('check')
            })
            return ()=>{ alive=false; serial.current++ }
          },[run])
          useEffect(()=>{
            if(!data.running || pending || error) return
            const timer=setTimeout(()=>run('status'),350)
            return ()=>clearTimeout(timer)
          },[data,run,pending,error])
          const busy=Boolean(data.running || pending)
          const { rows }=data
          const count=rows.filter(r=>r.available).length
          const batch=rows.filter(r=>r.available&&!r.review&&!r.missing).length
          const downloads=rows.filter(r=>r.available&&!r.ready).length
          const last=Math.max(0,...rows.map(r=>r.checked||0))
          const button=(title,click,cls='',disabled=busy,props={})=>h('button',{type:'button',className:cls,onClick:click,disabled,...props},title)
          const line=(...children)=>h('div',{className:'line'},...children)
          function card(r) {
            const show=open===r.name
            const ask=show&&confirm
            const issue=r.issue && text(r.issue)
            const notice=r.state==='blocked'||r.issue==='inactiveNew'
            const waiting=r.state==='downloading'||r.state==='installing'||r.state==='checking'
            const action=r.legacy?'review':!r.ready?'update':r.origin==='git'?'gitUpdate':'install'
            const applied=r.applied&&r.state!=='current'?(r.state==='restored'?'hotRestore':'hot'):r.state
            const caution=r.legacy || r.review || r.missing
            const start=()=>{if(caution) {setOpen(r.name); setConfirm('install')} else run('install',r)}
            const done=['installed','current','restored'].includes(r.state)
            return h('article',{key:r.name,'data-plugin':r.name,'data-state':r.state},
              h('div',{className:'row'},
                h('div',{className:'badge'},icon(r.name,21)),
                h('div',{className:'identity'},h('strong',null,t(r.name)),
                  h('div',{className:'meta'},r.legacy?r.installed+' ':null,r.current||'—',
                    r.available&&h('em',null,'→ '+r.latest),' · ',t(r.origin),!r.enabled&&' · '+t('off'),
                    r.ready&&h('span',{className:'ready'},' · '+t('downloaded')))),
                h('div',{className:'control'},
                  waiting?h('small',{role:'status'},t(r.state),r.state==='downloading'&&r.size?' '+Math.floor(100*r.received/r.size)+'%':''):
                  r.available?button(t(action),start,'action'):
                  r.state==='error'?button(t('retry'),()=>run('check',r)):
                  r.state!=='blocked'&&h('small',{className:done?'ok meta':'meta'},done&&icon('check',14),t(done?applied:r.state)),
                  button(icon('arrow'),()=>{setOpen(show?'':r.name);setConfirm('')},'tiny',false,
                    {'aria-label':t(r.name)+' · '+t('details'),'aria-expanded':show}))),
              r.state==='downloading'&&h('progress',{value:r.size?r.received:undefined,max:r.size,'aria-label':t(r.name)}),
              r.restartReason&&r.restartReason!=='restart'&&h('div',{className:'more',role:'note'},t(r.restartReason)),
              issue&&h('div',{role:notice?'note':'alert',className:notice?'more':''},issue),
              show&&h('div',{className:'more'},
                r.origin==='git'&&h('small',null,t('gitNote')),
                r.legacy&&!notice&&h('div',null,t('legacy')),
                r.legacy&&!notice&&r.name==='dsh-longturn'&&h('div',null,t('longNote')),
                r.review&&!r.legacy&&r.available&&h('div',null,t(r.name==='dsh-session-workbench'?'major':'caution')),
                r.missing&&h('div',null,t('missing')),
                r.notes&&h('div',{className:'notes'},r.notes),
                line(r.url?h('a',{href:r.url,target:'_blank',rel:'noopener noreferrer'},t('release')):h('small',null,r.installed),
                  r.available&&!r.ready&&!waiting&&button(t(r.received?'resume':'download'),()=>run('download',r)),
                  r.ready&&h('small',null,t('downloaded')+' · '+(r.size/1048576).toFixed(2)+' MB')),
                r.ready&&r.origin==='git'&&!ask&&button(t('cachedInstall'),()=>setConfirm('installCached')),
                ask==='installCached'&&h('div',null,t('switchSource')),
                r.previous&&!ask&&button(t('rollback')+' '+r.previous,()=>setConfirm('rollback')),
                ask==='rollback'&&r.previousName!==r.installed&&h('div',null,t('oldStill')),
                ask&&line(h('strong',null,ask==='rollback'?t('restoreAsk')+' '+r.previous:t(ask==='installCached'?'cachedInstall':action)+' · '+r.latest),
                  h('div',{className:'control'},button(t('cancel'),()=>setConfirm('')),button(t('confirm'),()=>{
                    setConfirm('');run(ask,r)
                  },'solid')))))
          }
          return h('section',{className:'mc-up','aria-label':t('nav')},
            h('style',null,css),
            h('div',{className:'line bar'},h('div',null,h('h2',null,t('nav')),
              h('div',{className:'meta','aria-live':'polite'},data.profile==='desktop'?'Desktop':'Web',' · ',rows.length+' '+t('total'),
                count>0&&h('em',null,' · '+count+' '+t('count')))),
              h('div',{className:'control'},
                data.cancellable?button(t('cancel'),()=>run('cancel'),'',pending):
                  button([h('span',{key:'ic',style:{display:'flex'}},icon('refresh')),data.running==='check'?t('checking'):t('check')],
                    ()=>{setConfirm('');run('check')},batch?'':'solid',busy||!rows.some(r=>r.state!=='blocked'&&r.state!=='restart')),
                downloads>0&&!data.cancellable&&button(t('downloadAll'),()=>{setConfirm('');run('downloadAll')}),
                batch>0&&button(t('all')+' ('+batch+')',()=>{setConfirm('');run('all')},'solid'))),
            error&&h('div',{role:'alert'},line(text(error),button(t('retry'),()=>run('status'),'',false))),
            count>batch&&h('small',null,(count-batch)+' '+t('held')),
            h('div',{className:'list'},rows.map(card),!error&&!rows.length&&data.profile&&h('div',{className:'empty'},t('empty'))),
            h('div',{className:'line foot'},h('div',{className:'prefs'},h('label',null,h('input',{type:'checkbox',checked:auto,onChange:e=>{
              try{localStorage.setItem(id+'.auto',e.target.checked?'1':'0');setAuto(e.target.checked)}
              catch{setError('unavailable')}
            }}),t('auto')),
            h('label',null,h('input',{type:'checkbox',checked:prefetch,onChange:e=>{
              try{localStorage.setItem(id+'.prefetch',e.target.checked?'1':'0');wantDownloads.current=e.target.checked;setPrefetch(e.target.checked)}
              catch{setError('unavailable')}
            }}),t('prefetch'))),
              button([h('span',{key:'ic',className:'meta'},icon('network')),t(data.running==='diagnose'?'testing':'diagnose')],()=>{
                setLogs(true);run('diagnose')
              },'tiny')),
            last>0&&h('small',null,t('last')+' · '+new Date(last).toLocaleTimeString()),
            (data.log||data.diagnostic||logs)&&h('details',{className:'more',open:logs,onToggle:e=>setLogs(e.currentTarget.open)},
              h('summary',null,t('log')),h('pre',null,[data.diagnostic,data.log].filter(Boolean).join('\n\n'))))
        }
        for(const [name,component,options] of [
          ['settings.section',Panel,{label:()=>t('nav'),order:84}],
          ['settings.section.icon',()=>icon('center',18),{}],
        ])ctx.slots.inject(name,()=>ctx.slots.register({name,id,...options},component))
      },
    }
  },
})
