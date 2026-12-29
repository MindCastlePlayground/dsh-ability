'use strict';

// Classify the requested outcome, not an individual step such as debugging.
// Only the phase is saved; the task itself stays in the conversation.
const waitForUser = /(?:等|待|经|需|由|让)我(?:来|明确)?(?:确认|同意|批准|过目|拍板|点头)|我(?:确认|同意|批准|拍板|点头)(?:方案)?(?:后|再|才)|(?:确认|批准)后再(?:改|修|实施|执行)|\b(?:wait for my (?:approval|confirmation)|(?:after|once|until) I (?:approve|confirm)|ask me before)\b/i;
const noReconfirmation = /(?:不要|不需要|无需|不用|不必|别)(?:再|每次)?(?:等待|等|待|让|经|向)?我(?:再|来|明确)?(?:确认|同意|批准|点头)|\b(?:do not|don't|no need to) wait for my (?:approval|confirmation)\b/gi;
const proposal = /(?:给|出|提|写|拟|列|要)(?:我|个|一个|一份|一下|出|具体|修复|解决|实施|修改|处理|改动|的)*(?:方案|建议)|\b(?:propose|suggest|draft (?:a )?plan|give me a plan)\b/i;
const noChange = /(?:别|不要|不准|禁止|无需|不必|不能|不)(?:擅自|直接|自行)?(?:修复|动手|动环境|动代码|修改|改动|改(?!变)|修|动(?=$|[，。]))|\b(?:(?:do not|don't|never) (?:modify|write|edit|change|fix|implement|touch)\b(?! (?:unrelated|other))|no changes)\b/i;
const onlyInvestigate = /(?:只|仅)(?:需|要|用)?(?:做)?(?:定位|排查|诊断|分析|调查|查|看|找出|给(?:我)?方案)|只读(?:模式|审查|排查|分析|检查|[，。；,\s]|$)|自主完成(?:根因分析|诊断报告)|不做(?:任何)?(?:修改|改动)|\b(?:read.only (?:review|investigation)|(?:diagnose|investigate|analyze|plan) only|only (?:diagnose|investigate|analyze))\b/i;
const autonomous = /(?:自主|自行|自动|独立|全程|完整|端到端)(?:完成|执行|处理|推进)?(?:闭环|解决|修好|修复|搞定)|(?:全程|自主|自行|独立)(?:完成|处理|搞定)|(?:直到|直至)(?:问题)?(?:彻底)?(?:修好|修复|解决|通过|完成)|\b(?:end.to.end|autonomously|until (?:it (?:works|passes)|fixed|resolved|complete))\b/i;
const investigate = /(?:定位|排查|诊断|调查|查明|找出|查找|分析|看看|看下|查一下|弄清|确认|检查).{0,60}(?:原因|根因|故障|异常|为什么|为何|报错|问题|失败|出错|怎么回事|错误|bug)|(?:根因|原因)(?:是?什么|在哪)|\b(?:diagnose|investigate|troubleshoot|analy[sz]e|root cause|why (?:is|does|did|are|can.t))\b/i;
const diagnosisStart = /^(?:排查|定位|诊断|调查|分析|为什么|为何|查查|找原因|查一下|看看|看下)/;
const action = /^(?:修好|修复|解决(?!方案)|修改|改动|改(?!进建议|法|完|过|后)|实现|开发|落地|执行方案|实施|写入|更新|安装|部署|重启|恢复|创建|新建|编辑|完成(?:修复|实现|开发|改动)|添加|新增|删除|调整|应用补丁)|^(?:把|将).{1,40}(?:修复|修好|改成|改掉|修改|解决|恢复)|^(?:please\s+)?(?:fix|repair|resolve|implement|change|apply|patch|update|modify|build|add|install|edit|write|create|restore)\b/i;
const approval = /^(?:按|照|按照)(?:(?:这个|该|原|上面(?:的)?|你的)?方案|你说的)(?:来|进行)?(?:改|修|做|实施|执行|完成)|^(?:go ahead (?:and |with )?(?:fix|implement|apply)|proceed with (?:the )?(?:fix|implementation))\b/i;
const description = /^(?:修复|修改|实现|安装|更新|部署|重启|执行|改动|恢复|创建|新建|编辑)(?:后|前|过|方案|建议|思路|原因|方法|了吗|是否|失败|报错|日志|记录|时|的|过程中|.{1,30}(?:后|时)(?:报错|失败|异常|出错)$)/;
const question = /(?:吗|么|呢|[?？])\s*[?？。]?$|^(?:如果|假如|是否|如何|怎么|为什么|为何|should |how |what if )/i;
const outcome = /^(?:搞定它|修到(?:正常|通过|可用)|(?:确保|让|使).{0,30}(?:恢复正常|恢复可用|恢复运行|能正常运行|正常工作|测试通过))/;

function clauses(text) {
  return text.split(/[，。！；,;!\n]|(?:并且?|然后|接着|之后|后再|找到后|定位后|(?:找到|查明|确认)(?:根因|原因)后|同时|顺便)(?=直接|自行|修|解|改|实施|执行|完成|实现)|\b(?:and|then)\s+/i)
    .map(part => part.trim().replace(/^(?:请你?|帮我|给我|麻烦|现在|直接|开始|继续|可以|自行|自动|先|再|只|仅|你|去|来|要|\s)+/, ''))
    .filter(Boolean);
}

// Only recognize an unambiguous single relative file. Do not turn a feature
// name, example, glob or a list into a one-file restriction.
function singleFile(prompt) {
  const start = /^(?:(?:请|帮我|本次|这次|\s)*(?:仅|只)(?:允许)?(?:修改|改动|编辑|改)|(?:please )?(?:only (?:edit|modify|change)|(?:edit|modify|change) only)\s+)/i;
  const prefix = start.exec(prompt.trim());
  if (!prefix) return null;
  const rest = prompt.trim().slice(prefix[0].length).trim();
  const match = /^`?([a-z0-9_\-./\\\u4e00-\u9fff]+\.[a-z0-9_-]+)`?\s*(?:这(?:一)?个文件)?(?:$|[。！]|[，,]\s*(?:别|不要|不改|禁止|其[他它]|用来|解决|修复|do not|no other))/i.exec(rest);
  const file = match?.[1].replace(/\\/g, '/').replace(/^\.\//, '');
  return file && !file.startsWith('/') && !file.split('/').includes('..') ? file : null;
}

function inferIntent(text, previous = {}) {
  const beforeApproval = text.replace(noReconfirmation, '').split(waitForUser);
  if (beforeApproval.length > 1) {
    // An approval checkpoint may follow a separately requested delivery.
    const prior = beforeApproval[0].trim();
    if (/[，。；,;!]$/.test(prior) && !/前[，。；,;!]$/.test(prior) && !onlyInvestigate.test(prior) && !noChange.test(prior)
        && clauses(prior).some(isAction)) return 'stage';
    return 'plan';
  }
  // A restriction on *other* files is not a prohibition on the requested edit.
  const task = text.replace(/(?:不要|别|不)(?:修改|改动?|动|碰)(?:其[他它]|别的|无关)[^，。,;\n]*/g, '')
    .replace(/(?:不要|别|不能|不应)(?:仅仅|只|仅)(?:定位|排查|分析|查|看|给(?:我)?方案)/g, '');
  if (onlyInvestigate.test(task) || noChange.test(task) || /(?:暂不|不要|禁止|先别)(?:实施|执行|落地)/.test(task)
      || /(?:只|仅)(?:给|要|出)/.test(task) && proposal.test(task)) {
    return proposal.test(task) ? 'plan' : 'diagnose';
  }
  const parts = clauses(task);
  if (parts.some(isAction) || parts.some(part => !question.test(part) && autonomous.test(part))) return 'deliver';
  if (proposal.test(task)) return 'plan';
  if (investigate.test(task) || parts.some(part => diagnosisStart.test(part))) {
    if (previous.intent === 'deliver' && /^(?:请)?(?:继续|接着|再深入|先查|先定位|先排查|先检查)|^continue\b/i.test(task)) return null;
    return 'diagnose';
  }
  return null;
}

function isAction(part) {
  return !question.test(part) && (approval.test(part) || outcome.test(part) || action.test(part) && !description.test(part));
}

const instructions = {
  diagnose: 'Diagnose only. Gather read-only evidence, distinguish proven facts from hypotheses, and report the cause or remaining uncertainty. Do not test guesses by changing files, configuration, dependencies, services or the environment. Suggest fixes without applying them.',
  plan: 'The user wants a proposal before implementation. Investigate read-only, present evidence and a plan, then wait for explicit permission to implement. An acknowledgement or “continue” alone does not authorize changes.',
  stage: 'Complete only the work explicitly requested before the approval checkpoint. Present that result, then wait. Do not start later steps without explicit approval.',
  deliver: 'Complete the authorized outcome. For an ongoing implementation, diagnosis and planning are intermediate steps. Check the cause against evidence, implement the necessary changes and verify the result without asking again. Continue through recoverable failures. Stop only at completion, a user-specified pause or a concrete blocker. A new question does not inherit permission to repair.',
};

function taskGuidance(contract) {
  if (contract.mode === 'answer' || contract.mode === 'monitor') {
    return 'Only answer or monitor as requested. Do not change the workspace or environment.';
  }
  const task = contract.mode === 'review' ? (contract.intent === 'plan' ? instructions.plan : instructions.diagnose)
    : contract.intent === 'stage' ? instructions.stage
    : contract.intent === 'deliver' ? instructions.deliver
      : 'Follow the requested outcome. Investigation alone calls for evidence without repairs. When the user requested an end-to-end result, continue through implementation and verification without asking again.';
  return task + ' Full Access and earlier tasks do not expand the request. Respect explicit limits.' +
    (contract.mode === 'change' ? ' Include only necessary callers and tests. Do not touch unrelated features or files outside an exclusive list.' : '');
}

module.exports = { inferIntent, singleFile, taskGuidance };
