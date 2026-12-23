import {
  agentPrompt,
  claudeCodeCommand,
  codexCommand,
  codexConfig,
  connectionHeaders,
  headerExamples,
  jsonConfig,
  oauthExamples,
  opencodeConfig,
} from '@mcp-commons/web/lib/snippets.ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { snippetConfig } from './snippets';

beforeEach(() => vi.stubGlobal('location', { origin: 'https://mcp.example' }));

describe('connectionHeaders', () => {
  it('sends only Authorization for the default site', () => {
    expect(connectionHeaders(snippetConfig, { credential: 't' })).toEqual({ Authorization: 'Bearer t' });
  });

  it('adds the site header for a custom site', () => {
    expect(connectionHeaders(snippetConfig, { credential: 't', apiUrl: 'https://m.example/x' })).toEqual({
      Authorization: 'Bearer t',
      'X-Moodle-URL': 'https://m.example/x',
    });
  });

  it('sends nothing without a credential', () => {
    expect(connectionHeaders(snippetConfig, {})).toEqual({});
  });
});

describe('snippets', () => {
  it('renders a generic JSON config', () => {
    const cfg = JSON.parse(jsonConfig(snippetConfig, { credential: 't', apiUrl: 'https://m.example' })) as {
      mcpServers: Record<string, unknown>;
    };
    expect(cfg.mcpServers.moodle).toEqual({
      type: 'http',
      url: 'https://mcp.example/mcp',
      headers: { Authorization: 'Bearer t', 'X-Moodle-URL': 'https://m.example' },
    });
  });

  it('renders a Claude Code command with one --header per header', () => {
    const cmd = claudeCodeCommand(snippetConfig, { credential: 't', apiUrl: 'https://m.example' });
    expect(cmd).toContain('claude mcp add --transport http moodle https://mcp.example/mcp');
    expect(cmd.match(/--header/g)).toHaveLength(2);
  });

  it('renders OAuth examples without any credentials', () => {
    expect(JSON.parse(jsonConfig(snippetConfig, {}))).toEqual({
      mcpServers: { moodle: { type: 'http', url: 'https://mcp.example/mcp' } },
    });
    expect(claudeCodeCommand(snippetConfig, {})).toBe(
      'claude mcp add --transport http moodle https://mcp.example/mcp',
    );
  });

  it('renders OpenCode and Codex configs with the headers', () => {
    const details = { credential: 't', apiUrl: 'https://m.example' };
    expect(JSON.parse(opencodeConfig(snippetConfig, details))).toMatchObject({
      mcp: {
        moodle: {
          type: 'remote',
          url: 'https://mcp.example/mcp',
          headers: { Authorization: 'Bearer t', 'X-Moodle-URL': 'https://m.example' },
        },
      },
    });
    expect(codexConfig(snippetConfig, details)).toBe(
      '[mcp_servers.moodle]\nurl = "https://mcp.example/mcp"\n' +
        'http_headers = { "Authorization" = "Bearer t", "X-Moodle-URL" = "https://m.example" }',
    );
  });

  it('lists the same agents for headers and OAuth, and OAuth examples carry no credentials', () => {
    const titles = (list: { title: string }[]) => list.map((e) => e.title);
    expect(titles(oauthExamples(snippetConfig))).toEqual(
      titles(headerExamples(snippetConfig, { credential: 't' })),
    );
    expect(oauthExamples(snippetConfig).every((e) => !/Bearer|token/i.test(e.code))).toBe(true);
  });

  it('reads the Codex token from an environment variable', () => {
    const cmd = codexCommand(snippetConfig, { credential: 't' });
    expect(cmd).toContain('export MOODLE_MCP_TOKEN=t');
    expect(cmd).toContain(
      'codex mcp add moodle --url https://mcp.example/mcp --bearer-token-env-var MOODLE_MCP_TOKEN',
    );
    expect(codexCommand(snippetConfig, {})).toBe('codex mcp add moodle --url https://mcp.example/mcp');
  });

  it('warns that commands cannot set a custom site, only when one is chosen', () => {
    const note = (apiUrl?: string) =>
      headerExamples(snippetConfig, { credential: 't', ...(apiUrl && { apiUrl }) }).find(
        (e) => e.title === 'Codex: command',
      )?.note;
    expect(note()).toBeUndefined();
    expect(note('https://m.example')).toMatch(/custom Moodle site/);
  });
});

describe('agentPrompt', () => {
  it('points the agent at llms.txt and at the endpoint', () => {
    const prompt = agentPrompt(snippetConfig);
    expect(prompt).toContain('https://mcp.example/llms.txt');
    expect(prompt).toContain('https://mcp.example/mcp');
    expect(prompt).toContain('list_courses');
    expect(prompt).not.toMatch(/X-Moodle-URL/);
  });

  it('names the site only when it differs from the default', () => {
    expect(agentPrompt(snippetConfig, { apiUrl: 'https://m.example' })).toContain(
      'My Moodle site is https://m.example',
    );
    expect(agentPrompt(snippetConfig, { apiUrl: 'https://m.example' })).toContain('X-Moodle-URL');
  });

  it('never contains a token', () => {
    expect(agentPrompt(snippetConfig, { apiUrl: 'https://m.example' })).not.toMatch(/Bearer [^<]/);
  });

  it('keeps the token out of the chat: it goes through a temporary file', () => {
    const prompt = agentPrompt(snippetConfig);
    expect(prompt).toMatch(/temporary file/);
    expect(prompt).toMatch(/do not ask me to paste the token into the chat/);
    expect(prompt).toMatch(/\$\(cat PATH\)/);
  });
});
