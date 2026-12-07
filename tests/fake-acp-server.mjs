import { createInterface } from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const bridges = new Map(),
  replies = new Map(),
  thinkingLevels = new Map();
let prompts = 0;
const variant = process.argv[2] ?? 'normal';
let sessions = 0,
  authCalls = 0,
  active = new Map(),
  cancelled = new Set();
const send = (x) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...x }) + '\n');
const update = (sessionId, update) =>
  send({ method: 'session/update', params: { sessionId, update } });
const configOptions = [
  {
    id: 'model',
    name: 'Model',
    category: 'model',
    type: 'select',
    currentValue: 'fake-model',
    options: [
      { value: 'fake-model', name: 'Fake Model' },
      { value: 'other-model', name: 'Other Model' },
    ],
  },
  ...(variant === 'thought'
    ? [
        {
          id: 'thinking_level',
          name: 'Thinking Level',
          category: 'thought_level',
          type: 'select',
          currentValue: 'high',
          options: [
            { value: 'low', name: 'Low' },
            { value: 'medium', name: 'Medium' },
            { value: 'high', name: 'High' },
            { value: 'xhigh', name: 'Extra' },
          ],
        },
      ]
    : []),
  {
    id: 'mode',
    name: 'Mode',
    category: 'mode',
    type: 'select',
    currentValue: 'default',
    options: [
      { value: 'default', name: 'Default' },
      { value: 'yolo', name: 'YOLO' },
    ],
  },
];
createInterface({ input: process.stdin }).on('line', async (line) => {
  const m = JSON.parse(line);
  if (!m.method) {
    replies.get(m.id)?.(m.result);
    replies.delete(m.id);
    return;
  }
  const { id, method, params: p } = m;
  const ok = (result) => send({ id, result });
  if (method === 'initialize') {
    if (variant === 'init-hang') return;
    return ok({
      protocolVersion: variant === 'v2' ? 2 : 1,
      agentCapabilities: {
        auth: { logout: {} },
        ...(variant.startsWith('bridge') ? { mcpCapabilities: { http: true } } : {}),
      },
      authMethods: [{ id: 'oauth-personal', name: 'Google' }],
      agentInfo: { name: 'fake-acp', version: 'test' },
    });
  }
  if (method === 'authenticate') {
    authCalls++;
    return ok({});
  }
  if (method === 'logout') return ok({});
  if (method === 'session/new') {
    if (variant === 'auth' && !authCalls)
      return send({ id, error: { code: -32000, message: 'Authentication required' } });
    const sid = 's' + ++sessions;
    bridges.set(sid, p.mcpServers);
    thinkingLevels.set(sid, 'high');
    return ok({ sessionId: sid, configOptions });
  }
  if (method === 'session/set_config_option') {
    if (p.configId === 'thinking_level') thinkingLevels.set(p.sessionId, p.value);
    return ok({ configOptions });
  }
  if (method === 'session/cancel') {
    cancelled.add(p.sessionId);
    if (variant !== 'ignore-cancel') {
      const rid = active.get(p.sessionId);
      if (rid) send({ id: rid, result: { stopReason: 'cancelled' } });
    }
    return;
  }
  if (method === 'session/prompt') {
    prompts++;
    if (variant === 'error')
      return send({ id, error: { code: -32602, message: 'secret test credential must not leak' } });
    if (variant === 'disconnect') return process.exit(7);
    active.set(p.sessionId, id);
    if (variant === 'hang') return;
    if (variant === 'ignore-cancel' && !p.prompt[0].text.includes('RECOVER')) {
      update(p.sessionId, {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text: 'waiting' },
      });
      return;
    }
    const sid = p.sessionId;
    if (variant === 'bridge-native') {
      update(sid, {
        sessionUpdate: 'tool_call',
        toolCallId: 'native',
        title: 'Run native command',
        kind: 'execute',
        status: 'pending',
      });
      return;
    }
    if (variant.startsWith('bridge') && bridges.get(sid)?.length) {
      const descriptor = bridges.get(sid)[0];
      const mcp = new Client({ name: 'fake-acp', version: '1' });
      await mcp.connect(
        new StreamableHTTPClientTransport(new URL(descriptor.url), {
          requestInit: {
            headers: Object.fromEntries(descriptor.headers.map((h) => [h.name, h.value])),
          },
        }),
      );
      const tools = (await mcp.listTools()).tools;
      const call = async (path) => {
        const acpId = 'native-' + path;
        const toolCall = {
          toolCallId: acpId,
          title: 'dsh-bridge_' + tools[0].name,
          status: 'pending',
          kind: 'other',
          _meta: { mcp: { server: 'dsh-bridge', tool: tools[0].name }, is_mcp_tool_call: true },
        };
        update(sid, { sessionUpdate: 'tool_call', ...toolCall });
        const rid = 'permission-' + path;
        const permission = new Promise((resolve) => replies.set(rid, resolve));
        send({
          id: rid,
          method: 'session/request_permission',
          params: {
            sessionId: sid,
            toolCall,
            options: [{ optionId: 'allow', kind: 'allow_once', name: 'Allow' }],
          },
        });
        if ((await permission).outcome.outcome !== 'selected')
          throw Error('Bridge permission denied');
        const result = await mcp.callTool({ name: tools[0].name, arguments: { path } });
        update(sid, { sessionUpdate: 'tool_call_update', toolCallId: acpId, status: 'completed' });
        return JSON.stringify(result);
      };
      try {
        let result;
        if (variant === 'bridge-parallel')
          result = (await Promise.all([call('first'), call('second')])).join('|');
        else if (variant === 'bridge-sequential')
          result = (await call('first')) + '|' + (await call('second'));
        else result = await call('x');
        update(sid, {
          sessionUpdate: 'agent_message_chunk',
          content: { type: 'text', text: 'PROMPTS=' + prompts + ' RESULT=' + result },
        });
        ok({ stopReason: 'end_turn' });
      } finally {
        await mcp.close();
      }
      return;
    }
    update('unrelated', {
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'WRONG' },
    });
    if (variant === 'tools') {
      update(sid, {
        sessionUpdate: 'tool_call',
        toolCallId: 'native-tool',
        title: 'Read file',
        kind: 'read',
        status: 'pending',
      });
      return;
    }
    if (variant === 'permission') {
      send({
        id: 'permission-1',
        method: 'session/request_permission',
        params: {
          sessionId: sid,
          toolCall: {
            toolCallId: 'native-tool',
            title: 'Run command',
            kind: 'execute',
            status: 'pending',
          },
          options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
        },
      });
      return;
    }
    update(sid, {
      sessionUpdate: 'agent_thought_chunk',
      content: { type: 'text', text: 'Thinking' },
    });
    // Split within a multibyte character and in the middle of the JSON frame.
    const bytes = Buffer.from(
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'session/update',
        params: {
          sessionId: sid,
          update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Olá ' } },
        },
      }) + '\n',
    );
    const split = bytes.indexOf(Buffer.from('á')) + 1;
    process.stdout.write(bytes.subarray(0, split));
    await new Promise((r) => setTimeout(r, 15));
    process.stdout.write(bytes.subarray(split));
    await new Promise((r) => setTimeout(r, 80));
    if (cancelled.has(sid)) return ok({ stopReason: 'cancelled' });
    const prompt = p.prompt[0].text;
    update(sid, {
      sessionUpdate: 'agent_message_chunk',
      content: {
        type: 'text',
        text:
          variant === 'echo'
            ? prompt
            : variant === 'thought'
              ? `thinking=${thinkingLevels.get(sid)}`
              : 'world',
      },
    });
    update(sid, { sessionUpdate: 'usage_update', used: 25, size: 200000 });
    ok({ stopReason: variant === 'refusal' ? 'refusal' : 'end_turn' });
  }
});
process.stdin.on('end', () => process.exit(0));
