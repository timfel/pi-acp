import test from 'node:test'
import assert from 'node:assert/strict'
import { PiAcpSession } from '../../src/acp/session.js'
import type { PiRpcProcess } from '../../src/pi-rpc/process.js'
import { FakeAgentSideConnection, FakePiRpcProcess, asAgentConn } from '../helpers/fakes.js'

test('forwards visible custom messages tagged with their customType', async () => {
  const conn = new FakeAgentSideConnection()
  const proc = new FakePiRpcProcess()

  new PiAcpSession({
    sessionId: 's1',
    cwd: process.cwd(),
    mcpServers: [],
    proc: proc as unknown as PiRpcProcess,
    conn: asAgentConn(conn)
  })

  proc.emit({
    type: 'message_end',
    message: { role: 'custom', customType: 'workflow', content: 'Step 2 done', display: true }
  })
  // No customType string -> no _meta; hidden and unflagged custom messages stay invisible.
  proc.emit({ type: 'message_end', message: { role: 'custom', content: 'plain', display: true } })
  proc.emit({ type: 'message_end', message: { role: 'custom', content: 'secret', display: false } })
  proc.emit({ type: 'message_end', message: { role: 'custom', content: 'unflagged' } })

  await new Promise(r => setTimeout(r, 0))

  assert.equal(conn.updates.length, 2)
  assert.deepEqual(conn.updates[0]!.update, {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: '\n\nStep 2 done\n\n' },
    _meta: { piAcp: { customType: 'workflow' } }
  })
  assert.deepEqual(conn.updates[1]!.update, {
    sessionUpdate: 'agent_message_chunk',
    content: { type: 'text', text: '\n\nplain\n\n' }
  })
})
