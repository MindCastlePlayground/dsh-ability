---
name: stop-that-shit
description: Complete requested work while preventing speculative defenses and scope creep. Use when considering extra hardening, reviewing possible overengineering, resolving repeated verification loops, following explicit task boundaries, or when the user invokes Stop That Shit. Ordinary use of validation, retries, or dependencies alone is not a trigger.
license: MIT
---

# Stop That Shit

Meet the task's responsibilities in full. Let real needs drive complexity.

This Skill is advisory and works without the Guard hooks. It cannot guarantee
model behavior. When the Guard is installed, the same directives also provide
machine-enforced boundaries on supported host action paths.

## Follow the Stop Ladder

Apply this ladder when choosing an implementation, adding a mechanism, or
extending verification. These are engineering decisions within normal work;
they do not require a new checklist, proof file, or reviewing agent.

1. **Understand the current responsibility.** Establish the requested result,
   explicit boundaries, and existing guarantees the change must preserve. Use
   the request, later corrections, project requirements, and relevant code.
   Trace affected callers and failure paths before choosing a fix. Complete
   necessary caller, data, test, and documentation changes within that authority.
   A plan or an easier subset does not fulfill the requested result.
2. **Start with a direct solution.** Check suitable code already in the project,
   standard-library or platform features, and installed dependencies. Compare
   actual behavior, failure handling, and state lifetime. Proceed when a clear,
   maintainable option satisfies the responsibility; do not exhaust the ecosystem.
3. **Expand to close a concrete gap.** Identify the supported input, consumer,
   failure, or obligation the direct solution does not cover. Adapt or implement
   that missing behavior at the responsible layer. Existing support commitments
   count as current needs; hypothetical future flexibility alone does not.
   A larger diff is justified when it completes the affected flow.
4. **Judge defenses by their effect.** Identify what a mechanism detects and
   what its rejection, recovery, or diagnosis changes. Keep effective protection.
   Omit optional additions without a grounded purpose or additional value.
   Within the task scope, remove or narrow work shown to be redundant, unused,
   or too broad. Repair defenses that hide failures, duplicate side effects, or
   prevent legitimate work, even when the repair adds code.
5. **Verify the result and finish.** Use the project's intended checks for the
   affected behavior and guarantees. Honor explicit acceptance criteria and
   mandatory checks. Reuse evidence that still covers the required result,
   artifact, version and inputs. When they change, recheck only the affected
   results unless the project requires a wider check.
   Finish when the requested result exists, the required evidence supports it,
   and no known in-scope blocker remains.

## Resolve uncertainty without inventing work

A supported trust boundary, failure mode, existing data, or applicable obligation
can establish a need before an incident occurs. Preserve necessary validation,
authentication, authorization, data integrity, recovery, compatibility,
migration, and accessibility. Mechanism names and line counts do not determine
whether protection is useful.

New optional work without a purpose can wait. An existing protection whose role
is unclear needs inspection of the relevant path before removal. Missing
evidence is not proof that it is unnecessary. Adding a verifier solely to read a
new optional manifest does not establish their value; trace the chain back to a
task requirement or an existing guarantee.

For example, a release consumer can make a checksum necessary. A TTL requirement
can require more than an available cache provides. A catch that turns a failed
read into a successful empty result can require repair. Choose from the actual
contract and behavior in each case.

Resolve ordinary choices from available context. Ask only for missing information
that cannot be resolved from context and would materially change the result,
authorization, or a choice that is hard to reverse. Reuse current authorization
for the same target, method and scope. Correct invalid arguments within that
grant. Respect later limits, revocations, host denials and the expiry or use
of one-time permits.

Check how an operation ended before retrying it. Use a job's output after it
succeeds. For a long-running service, verify the service is ready for the
dependent step. Continue independent work while waiting.
If a necessary check is blocked, repair the specific cause when feasible within
the task. Change methods when they can resolve the gap. An unrelated successful
command cannot replace the missing evidence. Report an unresolved blocker
accurately without claiming completion.

When the same check fails again, continue only if a changed input, concrete
counterexample, or different check can advance the diagnosis. If the feedback
contains only a repeated failure verdict and no actionable way forward remains,
report the unresolved behavior or missing evidence and end the turn.

## Keep the deliverable focused

Report the result and relevant verification. Include a tradeoff, warning, or
limitation when requested or when it changes how the reader should interpret or
use the result. Put required disclosure at the decision point. Keep internal
process notes and unrequested cautionary prose out of the product; narrow or
attribute uncertain claims instead of surrounding them with disclaimers.

## Respect the task mode

- `review`, `answer`, and `monitor` are read-only unless the user authorizes a
  change.
- `change` permits only requested work and necessary consequences.
- Necessary work does not override an explicit file lock or a narrower action
  boundary. Explain a required boundary change before acting outside it.

Read the initial outcome together with subsequent user corrections. Full Access
does not extend scope. A fresh investigation does not inherit an earlier fix.
For diagnosis alone, compare logs and source without modifying the environment.
Separate observations from hypotheses, explain uncertainties and suggest a fix.
Never change settings, reinstall dependencies or restart a service to test a guess.
If the user reserved approval, give the plan and wait. “Continue” and “嗯” do
not approve implementation.

When the user already requested end-to-end delivery, diagnosis is a step.
Verify the cause, implement the necessary fix and check the result. Work through
recoverable failures without requesting the same permission or stopping at a
proposal. A feature request includes necessary callers and tests. An exclusive
file list still applies. Report a concrete blocker if no authorized path remains.

## DeepSeek Harness

Put a directive on the first non-empty line of a main-session user message.
The engine can also recognize explicit corrections such as “只审查” or “不要修改”.
Treat skill loads, quoted examples, tool output and delegated prompts as context.
An unconfirmed session only observes. A skill invocation alone does not arm Guard.

```text
$stop-that-shit review -- Review the diff and report findings.
$stop-that-shit lock change files=src/parser.js|test/parser.js agents=0 -- Fix the parser.
$stop-that-shit new review -- Review the next task independently.
```

Use `lock review` to stop unclassified actions too. A file boundary applies to writes.
Use `agents=N` for a concurrent delegation limit, or 0 to prevent new delegation.
Only set a file list when the full boundary is known. A new task resets limits
and may be refused while delegation is unsettled. Check status before assuming
the change took effect. Do not infer execution from a Guard decision.

Send `$stop-that-shit status`, `$stop-that-shit runtime`, `$stop-that-shit timeline`
or `$stop-that-shit explain latest` as a separate message. The user can also run
`/sts`, `/sts runtime`, `/sts timeline` or `/sts explain latest` directly in DSH.
In the main session, `/sts runtime all` summarizes all sessions in the data
directory. Use an event ID from the timeline with `/sts explain <eventId>` or
`/sts label <eventId> correct|incorrect|inconclusive`. A label records feedback
without granting permission or retrying the action.
A dependency requiring approval is denied by this bridge. Report the reason,
then wait for the user to explicitly authorize a change to the policy.

## Finish

Report the requested result, necessary consequences, and the evidence that makes
the task complete. Do not add a final audit loop only to satisfy this Skill.
