# AI Narrative — предварительный публичный контракт v1

Статус: proposal, для согласования штабом. Не изменяет контракты других направлений. JavaScript ES modules, Node >=20, browser-compatible runtime. Не использует постоянное хранилище, прямой доступ к GitHub или файловой системе, не изменяет общий движок.

## Существующая архитектура

На базе c0f1f8e7b0c9b057b6e84b0e8581d712e7194195 createAI в ai.js предоставляет interpret/narrate/character/world с фиксированными схемами. session.js parseAction/checkedIntents/resolveIntent, validateTransition и modelNarration отделяют применение правил от художественного текста. worldState создаёт три стартовых места и три NPC; createNPC назначает npc-index; modelMemory/contextForNPC предоставляют контекст; knowledge.js хранит семейные сведения; changeRelation и simulateWorld являются источниками изменений мира. Эти файлы не менялись. Новый API не заменяет их.

## Вход и поставщик

Input: {turnId,revision,heroId,action,scene:{place},laws:[string],facts:[string],people:[{id,name,alive,location,...visibleProfile}]}.
ID ASCII [a-zA-Z0-9_:-], до 100 символов. revision — безопасное неотрицательное целое; action — непустой текст до 6000 UTF-16 единиц; laws/facts до 100 строк по 3000; people до 100. Идентичность NPC уникальна; временные ID не принимаются в people. Все facts, идентичности и поля профилей должны быть предварительно разрешены соответствующей аудитории. Модель не определяет доступность сведений. Порядок приоритета: action, laws, facts и основные сведения о сцене/личностях обязательны; необязательные профили и записи контекста сокращаются, а не удаляются из хранилища. Если обязательное превышает бюджет, запрос отклоняется. По умолчанию бюджет 24000 байт JSON, допустимо 1024–48000.

provider(request,{signal}) -> Promise<string|JSON object>. request.messages — system с фиксированными инструкциями и user с JSON данных. provider не имеет права менять состояние. createNarrativeProvider({mode,model,url,key},fetcher?) возвращает provider для Ollama, llama.cpp либо OpenAI-compatible cloud. Ключ только в памяти конфигурации, не в запросе модели или сохранениях; HTTPS для внешних адресов, локальный HTTP разрешён для не-cloud loopback, redirect:error. Ограничения envelope 192000 байт, ответ 48000 байт. Тестовые fetcher и provider — только в тестах. Не проверены реальные серверы или платёжные условия облачных поставщиков.

## Сценарий

createScenarioRequest(source) -> request; validateScenario(source,raw) -> {source,status,version,facts,additions,opening,unknowns,conflicts}; proposeScenario(source,provider,{timeoutMs}) -> Promise результата. source до 12000 UTF-16 единиц. Ошибки: error с code и исходным source, без фиктивной сцены. Возвращаемый status: proposed, conflict или error. Формат версии 1: facts — {kind,start,end,text}, kind fact/belief/law/relationship/character/circumstance; точные UTF-16 границы и цитата, совпадающая с source. additions — {type,text}, type character/location/relationship/conflict/circumstance; opening — предлагаемая сцена; unknowns — строки; conflicts — {reason,evidence:[source span,...]}, минимум два фрагмента. Исходный текст всегда сохранён; additions не являются фактами; обнаружение смысловых конфликтов зависит от модели, валидатор проверяет доказательства, а не истинность естественного языка. Нет побочных эффектов и автоматического создания мира. Главный штаб должен согласовать этап подтверждения исходных фактов и применения сценария.

## Контракт ответа

{version:1,turnId,revision,operations:[{id,type,actor,dependsOn:[],data}],clarification:null|string}
Максимум 48000 байт, 24 операции; неизвестные/лишние поля отклоняются. id уникален внутри хода. dependsOn — ранее объявленные ID, без повторов и циклов. При clarification операции пусты. Допустимые операции:
- playerAction: actor=heroId, data={kind,start,end,text,target?}; kind speech/attempt/intention/question/address/observe/travel/wait/modify; точные неперекрывающиеся упорядоченные фрагменты исходного ввода; интерпретация не означает успех.
- createNPC: actor=tmp:local, data={name,location,...profile}; location текущей сцены. age целое 0–10000 либо описание, profile включает name/race/gender/appearance/profession/occupation/personality/biography/motivation/goals/speech/status/role/significance/socialPosition/temperament/culture/beliefs/fears/preferences; цели, убеждения, страхи, предпочтения допускают ограниченные массивы строк. Никаких постоянных ID от модели.
- dialogue: actor=доступный живой NPC, data={text}, только в текущем месте.
- event: actor=narrator либо доступный NPC, data={text}; текст — предложение, не свершившийся факт.
- relationship: actor=NPC, data={target,reason,dimension?,direction?}; dimension trust/respect/sympathy/friendship/love/rivalry/dislike/fear/jealousy/duty/gratitude/dignity/conflict; direction increase/decrease/unchanged; оба поля вместе или отсутствуют. Числовые отношения не устанавливаются.
- memory, goal: actor=NPC, data={text}; только предложения.
- knowledge: actor=NPC, data={target,text}; передача разрешается внешними правилами знаний.
- updateProfile: actor=NPC, data содержит motivation/goals/status (строки); неизменяемые поля, повторяющиеся изменения одного поля запрещены.
Новый NPC может быть целью последующих операций только с явной зависимостью от createNPC. Дубликат имени в предоставленном контексте консервативно отклоняется: неоднозначность требует повторного запроса с конкретным существующим ID или решения реестра. validateProposal(raw,input) возвращает проверенную JSON-копию либо бросает Error; побочных эффектов нет. Смысловую проверку закона/хронологии/личности, релевантность, разрешённость изменения и покрытие действия выполняет внешний движок, а не regex или свободный текст модели.

## Контекст и интерфейсы

buildRequest(input,{maxBytes}) -> request или Error; без побочных эффектов.
prepareTurnContext(command,deps) -> Promise<input> или Error. command={turnId,revision,heroId,action}; deps.readWorld({turnId,revision,heroId}) -> {revision,scene,laws,facts}; deps.readPeople({turnId,revision,heroId,place}) -> разрешённые профили этой ревизии. Оба read-only и должны обеспечить согласованную ревизию.
view={audience,visibleAction,records:[{audience,kind,text}]}; kinds fact/belief/rumor/memory/relationship/promise/event/goal; максимум 200 входных записей по 2000 символов. Для NPC visibleAction — то, что он действительно наблюдал, не полный приватный ввод героя. Для героя используется собственный action. Записи иной аудитории исключаются, чужие дополнительные профили не попадают в запрос конкретного NPC. Публичные facts и основные идентичности должны быть уже разрешены аудитории внешним адаптером. Личные убеждения не объективные факты.
buildScopedRequest(input,view,options) -> request или Error. validateScopedProposal(raw,input,view) -> proposal или Error: для NPC только собственные dialogue, без clarification и мутаций. runScopedTurn(input,{view,provider,lookup,commit},options) -> результат, применяет ограничения scope. Это отдельный запрос для одного говорящего, не готовая многофазная оркестрация нескольких говорящих в одной транзакции. Не хранит память.

## Транзакционный интерфейс

Рекомендуемая точка входа для дальнейшей интеграции: runValidatedTurn(input,deps,options). Низкоуровневый runTurn(input,{provider,lookup,commit},options) — изолированный исполнитель; не подключать напрямую к UI без доверенного адаптера. options={timeoutMs:30000,maxAttempts:1,maxBytes:24000}; timeout 1–90000 ms, attempts 1–3, повтор только timeout/unavailable до commit. rate_limit и невалидные ответы не повторяются автоматически. Для приватного контекста передать deps.view. Оба возвращают Promise результата, не имеют собственного хранилища.

lookup(turnId) -> null или {input,result} из доверенного журнала. Повторный input должен совпасть канонически; при совпадении возвращается подтверждённый result без запроса модели и записи. Сохранить также проверенный proposal, версии, operation IDs, bindings, события и ревизию для аудита/восстановления. Восстановление и проверка целостности журнала — Persistence. При возобновлении запроса использовать исходную ревизию/контекст, а не новый снимок с тем же turnId.
findCandidate({revision,place,profile}) -> {status:'new'} | {status:'existing',profile:{id,alive,location,...}} | {status:'ambiguous'}. Только чтение. Существующий кандидат должен быть жив, в месте сцены, с постоянным ID. Неоднозначность/ошибка отклоняет весь запрос. Повторное определение личности внутри транзакции обязательно.
checkSemantics({input,proposal,matches}) -> {status:'approved'|'rejected',reason?}. Только чтение, проверяет законы мира, хронологию, личность, авторство/видимость реплик, последствия действий, отношения, допустимость всех операций. matches — карта temp -> {status:'new'} либо {status:'existing',id}. Предварительная проверка не заменяет проверку внутри commit.

commit({input,proposal,matches?}) -> Promise receipt. Единственная зависимость с разрешённым побочным эффектом. Должна атомарно проверить expected revision, turnId, operation IDs, повтор/конфликт, полномочия, текущие профили, ограничения мира и все зависимости; разрешить временные ID; применить все принятые операции, сгенерировать достоверные публичные события и сохранить журнал в той же транзакции либо не применить ничего. Не использовать последовательность потенциально частичных записей. При конкуренции/неопределённости нельзя повторно создавать NPC. На успехе {status:'committed',turnId,revision:input.revision+1,events:[{text,actorId?}],bindings?}; bindings обязательны для каждого createNPC: {'tmp:local':{id:permanent,status:'created'|'reused'}}. Для новых ID не допускается конфликт; для совпадения binding должен соответствовать read-only match. events до 1000, text до 6000, actorId не временный. Не включать в receipt скрытые данные. На атомарном отказе {status:'rejected'}. Исключение после вызова commit либо неполное подтверждение означает неопределённый результат, не гарантированный откат.

## UI / ошибки

result.status: committed (только подтверждённые events), rejected (events:[]), clarification (question, без изменения), error (events:[], code), unknown (events:[], code, требуется read-only восстановление по turnId, НЕ слепой повтор). Коды включают engine_rejected, invalid_receipt, invalid_binding_receipt, commit_outcome_unknown, invalid_input_or_model_response, missing_consistency_adapter, invalid_audience_context, model_error, timeout, unavailable, rate_limit, http_error, invalid_response, oversize, configuration. Никакие ключи или сообщения ошибок внешнего API не публикуются. UI показывает только разрешённые подтверждённые события или понятный статус ошибки; pending proposal не является текстом состоявшегося события. Отказ модели не двигает время. Для committed не выводить отдельно сырой ответ LLM.

## INTEGRATION REQUEST

Направление AI Narrative. Требуемые компоненты: NPC Registry (readPeople/findCandidate/атомарные bindings), NPC Memory (доступные аудитории facts/records и observed action), World Simulation и session/rules/validation (readWorld/checkSemantics/commit), Persistence (lookup + атомарный журнал), Android (результат и уточнение). Причина — существующие интерфейсы не поддерживают единую транзакцию всех предлагаемых операций. Предлагаемые входы/выходы/ошибки описаны выше; обязательными для других направлений станут только после согласования штабом. Возможно понадобится расширить session.js, ai.js, validation.js, rules.js, world.js, save.js и глобальную схему, но в этой ветке их изменять запрещено и они не изменялись. Совместимость 0.6.0 и старых сохранений должна быть проверена отдельно, включая миграцию без удаления данных. Испытания: реальная атомарность/rollback, конкурирующие ходы и stale revision, восстановление после потери подтверждения, реальный реестр и память с секретами, переход поколения/смерть/перемещение, многосторонние диалоги, сценарий политического брака, все исходные 97 тестов и согласованный CI. Не превышать 500 игровых лет.

## Команды проверки

node --test tests/ai-narrative*.test.mjs

Отдельно node --test tests/ai-narrative-load.test.mjs. Не изменять package.json и общие workflows. Нагрузочный тест использует тестовый адаптер, не производственное хранилище или реальную модель.
