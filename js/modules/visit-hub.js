// USOAP CMA CAP Takip - Phase 5 / Visit Management Hub v8
(function(){
    'use strict';

    const VISIT_HUB_VERSION = '1.0-rc1.4.26';
    const VISIT_TABS = [
        'visits','visit-management','visit-scope','visit-workspace','visit-followup',
        'visit-consultation','visit-reports','icao-visit-validation','visit-analysis','visit-audit'
    ];

    const WORKFLOW_PICKER_TABS = new Set([
        'visits','visit-scope','visit-workspace','visit-followup',
        'visit-consultation','visit-reports','icao-visit-validation'
    ]);
    const INTERNAL_WORKFLOW_TABS = new Set(['visit-workspace','visit-followup','visit-consultation','visit-reports']);

    const PHASES = {
        planning: {
            order:1, icon:'🗓️', label:'Planlama',
            description:'Ziyaret türü, tarih, denetim alanları, birimler, ekip ve takvim planı.',
            primary:'visits',
            tools:[
                {tab:'visits', label:'Plan & Kayıtlar', icon:'📋'},
                {tab:'visit-management', label:'Takvim & Yönetim', icon:'📅'}
            ]
        },
        preparation: {
            order:2, icon:'🧩', label:'Hazırlık',
            description:'PQ/CAP kapsamı, hazırlık kayıtları, kanıt planı ve validasyon adaylarının kapsamlandırılması.',
            primary:'visit-scope',
            tools:[
                {tab:'visit-scope', label:'Kapsam & Hazırlık', icon:'🗂️'},
                {external:'validation-readiness', label:'Validasyon Adayları', icon:'🎯'}
            ]
        },
        field: {
            order:3, icon:'🧭', label:'Saha Çalışması',
            description:'PQ/CAP bazında görüşme, saha notu, kanıt doğrulama, bulgu/gözlem ve değerlendirme kayıtları.',
            primary:'visit-workspace',
            tools:[{tab:'visit-workspace', label:'Saha Çalışma Alanı', icon:'📝'}]
        },
        followup: {
            order:4, icon:'⏱️', label:'Takip',
            description:'Takip tarihleri, ek kanıt, sorumlular, danışılacak makamlar ve açık işlerin kapatılması.',
            primary:'visit-followup',
            tools:[
                {tab:'visit-followup', label:'Takip Yönetimi', icon:'✅'},
                {tab:'visit-consultation', label:'Danışma Yönetimi', icon:'💬'}
            ]
        },
        results: {
            order:5, icon:'📝', label:'Sonuç & Rapor',
            description:'Ziyaret sonuçlarının konsolidasyonu, PDF/Excel raporları ve ICAO resmî validasyon sonuçları.',
            primary:'visit-reports',
            tools:[
                {tab:'visit-reports', label:'Ziyaret Raporları', icon:'📄'},
                {tab:'icao-visit-validation', label:'ICAO Resmî Validasyon', icon:'🌐'}
            ]
        },
        history: {
            order:6, icon:'📚', label:'Geçmiş & Analiz',
            description:'PQ/CAP zaman çizelgesi, ziyaret karşılaştırmaları, tekrarlanan sorunlar ve denetim izi.',
            primary:'visit-analysis',
            tools:[
                {tab:'visit-analysis', label:'PQ/CAP Geçmişi & Analiz', icon:'📈'},
                {tab:'visit-audit', label:'Değişiklik Geçmişi', icon:'🧾'}
            ]
        }
    };

    const TAB_TO_PHASE = {};
    Object.entries(PHASES).forEach(([phase, cfg]) => {
        cfg.tools.forEach(tool => { if (tool.tab) TAB_TO_PHASE[tool.tab] = phase; });
    });

    function esc(value){
        return String(value == null ? '' : value)
            .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
            .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
    }

    function visitRecords(){
        try { return typeof getVisitRecords === 'function' ? getVisitRecords() : []; }
        catch(_){ return []; }
    }

    function phaseButtons(activePhase){
        return Object.entries(PHASES).sort((a,b)=>a[1].order-b[1].order).map(([key,cfg]) =>
            `<button type="button" class="visit-hub-phase ${key===activePhase?'active':''}" onclick="openVisitHub('${key}')"><span class="visit-hub-phase-order">${cfg.order}</span><span class="visit-hub-phase-icon">${cfg.icon}</span><span>${esc(cfg.label)}</span></button>`
        ).join('');
    }

    function toolButtons(activeTab, activePhase){
        const cfg=PHASES[activePhase] || PHASES.planning;
        return cfg.tools.map(tool => {
            const isActive = tool.tab === activeTab;
            if(tool.external){
                return `<button type="button" class="visit-hub-tool external" onclick="switchTab('${esc(tool.external)}')">${tool.icon||'↗️'} ${esc(tool.label)} <span class="visit-hub-external-mark">↗</span></button>`;
            }
            return `<button type="button" class="visit-hub-tool ${isActive?'active':''}" onclick="openVisitHubView('${esc(tool.tab)}')">${tool.icon||'•'} ${esc(tool.label)}</button>`;
        }).join('');
    }

    function visitContextHtml(activeTab) {
        if (!WORKFLOW_PICKER_TABS.has(activeTab)) return '';
        const officialResults = activeTab === 'icao-visit-validation';
        if (officialResults && document.getElementById('icaoStateResultsPanel')?.hidden === false) return '';
        const selected = getSelectedVisitWorkflowRecord();
        const records = visitRecords().sort((a,b) =>
            String(a.visitName||'').localeCompare(String(b.visitName||''),'tr') ||
            String(a.plannedStart||'').localeCompare(String(b.plannedStart||''))
        );
        const makeGroup = (official,label) => {
            const options = records.filter(v=>isIcaoOfficialVisit(v) === official).map(visit=>{
                const name = visit.visitName || 'Adsız ziyaret';
                const date = visit.plannedStart ? formatVisitDate(visit.plannedStart) : '';
                const type = official ? ICAO_VISIT_TYPES[visit.icaoVisitType] || 'ICAO' : VISIT_TYPES[getVisitType(visit)] || VISIT_TYPES.internal;
                const display = [name,type,date].filter(Boolean).join(' · ');
                return `<option value="${esc(visit.id)}" ${selected?.id===visit.id?'selected':''}>${esc(display)}</option>`;
            });
            return options.length ? `<optgroup label="${label}">${options.join('')}</optgroup>` : '';
        };
        const requiresVisit = officialResults || activeTab==='visit-workspace' || activeTab==='visit-scope';
        const prompt = requiresVisit ? 'Bir ziyaret seçin' : (INTERNAL_WORKFLOW_TABS.has(activeTab) ? 'Tüm iç ziyaretler' : 'Tüm ziyaretler');
        let message = '';
        if (selected && isIcaoOfficialVisit(selected) && INTERNAL_WORKFLOW_TABS.has(activeTab)) {
            message = 'Bu aşama iç ziyaretler içindir. ICAO resmî sonuçlarını Sonuç &amp; Rapor aşamasından açabilirsiniz.';
        } else if (selected && !isIcaoOfficialVisit(selected) && officialResults) {
            message = 'Bu görünüm için bir ICAO resmî ziyareti seçin.';
        }
        return `<div class="visit-hub-context">
            <label for="visitWorkflowSelect">Ziyaret</label>
            <select id="visitWorkflowSelect" aria-describedby="visitWorkflowHint" onchange="chooseVisitWorkflow(this.value)">
                <option value="">${prompt}</option>
                ${makeGroup(false,'İç ziyaretler')}${makeGroup(true,'ICAO resmî ziyaretleri')}
            </select>
            <span id="visitWorkflowHint" role="status">${message}</span>
        </div>`;
    }

    function headerHtml(activeTab){
        const activePhase = TAB_TO_PHASE[activeTab] || 'planning';
        const cfg=PHASES[activePhase];
        return `<section class="visit-hub-header" data-visit-hub-version="${VISIT_HUB_VERSION}">
            <div class="visit-hub-title-row">
                <div>
                    <div class="visit-hub-eyebrow">USOAP CMA · Operasyon</div>
                    <h2>🧭 Ziyaret Yönetimi</h2>
                </div>
                <div class="visit-hub-title-actions">
                    <button type="button" onclick="openVisitForm()">➕ Yeni Ziyaret</button>
                </div>
            </div>
            <div class="visit-hub-process" role="navigation" aria-label="Ziyaret süreci">${phaseButtons(activePhase)}</div>
            <div class="visit-hub-subnav"><div><b>${cfg.icon} ${esc(cfg.label)}</b><small>${esc(cfg.description)}</small></div><div class="visit-hub-tools">${toolButtons(activeTab,activePhase)}</div></div>
            ${visitContextHtml(activeTab)}
        </section>`;
    }

    let headerHolder = null;
    let lastHeaderHtml = '';

    function updateVisibleHeader(activeTab) {
        const tab = document.getElementById('tab-'+activeTab);
        if (!tab) return;
        if (!headerHolder) {
            headerHolder = document.createElement('div');
            headerHolder.className = 'visit-hub-header-holder';
        }
        if (headerHolder.parentNode !== tab) tab.prepend(headerHolder);
        const html = headerHtml(activeTab);
        if (html === lastHeaderHtml) return;
        const pickerFocused = document.activeElement?.id === 'visitWorkflowSelect';
        headerHolder.innerHTML = html;
        lastHeaderHtml = html;
        if (pickerFocused) document.getElementById('visitWorkflowSelect')?.focus({preventScroll:true});
    }

    window.openVisitHub=function(phase='planning'){
        const selected = getSelectedVisitWorkflowRecord();
        if (phase === 'results' && selected && isIcaoOfficialVisit(selected)) return window.openVisitHubView('icao-visit-validation');
        const cfg=PHASES[phase] || PHASES.planning;
        return window.openVisitHubView(cfg.primary);
    };

    window.openVisitHubView=function(tabId){
        if(!VISIT_TABS.includes(tabId)) return false;
        return typeof switchTab==='function' && switchTab(tabId);
    };

    window.syncVisitHubNavigation=function(activeTab){
        const hubBtn=document.getElementById('btn-tab-visit-hub');
        if(!VISIT_TABS.includes(activeTab)){
            if(hubBtn){ hubBtn.classList.remove('active'); hubBtn.style.color='var(--muted)'; }
            return;
        }
        updateVisibleHeader(activeTab);
        if(hubBtn){
            hubBtn.classList.add('active');
            hubBtn.style.color='var(--primary)';
            const group=hubBtn.closest('.nav-group');
            if(group) group.classList.add('open');
        }
    };

    window.refreshVisitHubSummary=function(){
        const active=document.querySelector('.tab-content.active');
        if(active && active.id && active.id.startsWith('tab-')){
            const tabId=active.id.slice(4);
            if(VISIT_TABS.includes(tabId)) updateVisibleHeader(tabId);
        }
    };

    window.runVisitHubSelfCheck=function(){
        const missingTabs=VISIT_TABS.filter(id=>!document.getElementById('tab-'+id));
        const phaseTargets=Object.entries(PHASES).flatMap(([phase,cfg])=>cfg.tools.filter(t=>t.tab).map(t=>({phase,tab:t.tab,exists:!!document.getElementById('tab-'+t.tab)})));
        const result={
            passed:missingTabs.length===0 && !!document.getElementById('btn-tab-visit-hub') && phaseTargets.every(x=>x.exists),
            version:VISIT_HUB_VERSION,
            missingTabs,
            phaseTargets,
            visitCount:visitRecords().length,
            visitTypes:Object.keys(VISIT_TYPES||{})
        };
        console.log('Ziyaret Yönetimi Hub öz denetimi:',result);
        return result;
    };

    function init(){
        const active=document.querySelector('.tab-content.active');
        if(active && active.id && active.id.startsWith('tab-')) window.syncVisitHubNavigation(active.id.slice(4));
    }

    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
