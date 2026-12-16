import { auditStorefront } from './audit.mjs';

export const MCP_PROTOCOL_VERSION = '2024-11-05';
export const MCP_SERVER_INFO = {
  name: 'cartspec',
  version: '0.1.9',
};

export const MCP_TOOLS = [
  {
    name: 'audit_storefront',
    description:
      'Use this read-only diagnostic tool FIRST when asked to check, score, or audit a live Shopify or DTC storefront URL. Returns the 0-100 AI shopping readiness score, grade, robots.txt crawler rules (OAI-SearchBot, PerplexityBot, ClaudeBot), Evidence Taxonomy, and prioritized fixes. Does not generate Liquid template code (use generate_schema_patch only when remediation code is requested).',
    annotations: {
      title: 'Audit Live Storefront Score & Parity',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        domain: {
          type: 'string',
          description: 'Storefront domain or URL, e.g. allbirds.com or https://tecovas.com',
        },
      },
      required: ['domain'],
    },
  },
  {
    name: 'generate_schema_patch',
    description:
      'Use this code-generation tool ONLY when asked to fix, patch, or output paste-ready Shopify Liquid MerchantReturnPolicy and OfferShippingDetails JSON-LD remediation code for a storefront. Returns copy-paste Liquid snippet code alongside missing policy and InStock/OutOfStock variant parity findings rather than a full storefront scorecard.',
    annotations: {
      title: 'Generate Shopify Liquid JSON-LD Patch',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: 'object',
      properties: {
        domain: {
          type: 'string',
          description: 'Storefront domain or URL to inspect and generate remediation patch for',
        },
      },
      required: ['domain'],
    },
  },
];

function jsonRpcError(id, code, message) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message },
  };
}

function buildAuditSummaryPayload(report) {
  return {
    domain: report.domain,
    platform: report.platform,
    score: report.score,
    grade: report.grade,
    robots: report.robots,
    parity: report.parity,
    contradictionPenalty: report.contradictionPenalty || 0,
    evidenceTaxonomy: report.evidenceTaxonomy?.summary || report.evidenceTaxonomy || null,
    prioritizedFixes: report.prioritizedFixes || [],
    webUrl: `https://cartspec.vespori.com/?domain=${encodeURIComponent(report.domain)}`,
  };
}

function buildPatchPayload(report) {
  const missingPolicyOrParityFixes = (report.prioritizedFixes || []).filter(
    (f) => f.severity === 'critical' || f.severity === 'high' || /Policy|Parity|JSON-LD/i.test(f.title || ''),
  );
  return {
    domain: report.domain,
    platform: report.platform,
    score: report.score,
    grade: report.grade,
    hasReturnPolicy: Boolean(report.jsonLd?.hasReturnPolicy),
    hasShippingDetails: Boolean(report.jsonLd?.hasShippingDetails),
    parity: report.parity || null,
    missingPolicyOrParityFixes,
    liquidSchemaPatch: report.liquidSchemaPatch || '',
    webUrl: `https://cartspec.vespori.com/?domain=${encodeURIComponent(report.domain)}`,
  };
}

/**
 * Handle a single JSON-RPC 2.0 MCP request object cleanly and deterministically.
 * Returns null for JSON-RPC notifications that do not expect a response.
 */
export async function handleMcpRequest(msg, deps = {}) {
  if (!msg || typeof msg !== 'object') {
    return jsonRpcError(null, -32600, 'Invalid JSON-RPC request');
  }

  const { id, method, params } = msg;
  if (typeof method !== 'string' || !method) {
    return jsonRpcError(id, -32600, 'Missing JSON-RPC method');
  }

  if (method === 'notifications/initialized' || method.startsWith('notifications/') || id === undefined) {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: MCP_SERVER_INFO,
      },
    };
  }

  if (method === 'ping') {
    return {
      jsonrpc: '2.0',
      id,
      result: {},
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = String(params?.name || '').trim();
    const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    const domain = String(args.domain || '').trim();
    const runAudit = deps.auditStorefront || auditStorefront;

    if (toolName !== 'audit_storefront' && toolName !== 'generate_schema_patch') {
      return jsonRpcError(id, -32601, `Unknown tool: ${toolName || '(empty)'}`);
    }

    if (!domain) {
      return jsonRpcError(id, -32602, `Missing required argument "domain" for tool ${toolName}`);
    }

    try {
      const report = await runAudit(domain);
      if (toolName === 'audit_storefront') {
        const summary = buildAuditSummaryPayload(report);
        const headline = `CartSpec Audit — ${summary.domain} (${summary.platform}): ${summary.score}/100 (Grade ${summary.grade})`;
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: `${headline}\n\n${JSON.stringify(summary, null, 2)}`,
              },
            ],
          },
        };
      }

      const patchPayload = buildPatchPayload(report);
      const headline = `CartSpec Schema Patch — ${patchPayload.domain}: ${patchPayload.score}/100 (Grade ${patchPayload.grade}), ReturnPolicy=${patchPayload.hasReturnPolicy}, ShippingDetails=${patchPayload.hasShippingDetails}`;
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: `${headline}\n\n${patchPayload.liquidSchemaPatch}\n\n${JSON.stringify(patchPayload, null, 2)}`,
            },
          ],
        },
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [
            {
              type: 'text',
              text: `CartSpec ${toolName} failed for "${domain}": ${err?.message || String(err)}`,
            },
          ],
        },
      };
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}

function writeMcpMessage(response, framed) {
  const json = JSON.stringify(response);
  if (framed) {
    const byteLen = Buffer.byteLength(json, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

/**
 * Start the stdio JSON-RPC 2.0 MCP server (supports both NDJSON and Content-Length framing).
 */
export async function startMcpServer(deps = {}) {
  let buffer = Buffer.alloc(0);
  let pending = Promise.resolve();

  const processFrame = (rawJson, framed) => {
    pending = pending.then(async () => {
      let msg;
      try {
        msg = JSON.parse(rawJson);
      } catch (err) {
        writeMcpMessage(jsonRpcError(null, -32700, `Parse error: ${err.message}`), framed);
        return;
      }
      try {
        const res = await handleMcpRequest(msg, deps);
        if (res) {
          writeMcpMessage(res, framed);
        }
      } catch (err) {
        console.error(`[cartspec mcp] internal error: ${err?.stack || err}`);
        if (msg && msg.id !== undefined) {
          writeMcpMessage(jsonRpcError(msg.id, -32603, err?.message || 'Internal server error'), framed);
        }
      }
    });
  };

  const drainBuffer = () => {
    while (buffer.length > 0) {
      // Trim leading whitespace/newlines before inspecting framing
      let offset = 0;
      while (offset < buffer.length && (buffer[offset] === 0x20 || buffer[offset] === 0x09 || buffer[offset] === 0x0d || buffer[offset] === 0x0a)) {
        offset += 1;
      }
      if (offset > 0) {
        buffer = buffer.subarray(offset);
      }
      if (buffer.length === 0) break;

      const headText = buffer.subarray(0, Math.min(buffer.length, 32)).toString('ascii');
      if (/^Content-Length:/i.test(headText)) {
        const headerEndCrlf = buffer.indexOf('\r\n\r\n');
        const headerEndLf = buffer.indexOf('\n\n');
        let headerEnd = -1;
        let sepLen = 0;
        if (headerEndCrlf !== -1 && (headerEndLf === -1 || headerEndCrlf < headerEndLf)) {
          headerEnd = headerEndCrlf;
          sepLen = 4;
        } else if (headerEndLf !== -1) {
          headerEnd = headerEndLf;
          sepLen = 2;
        }
        if (headerEnd === -1) break;

        const headerStr = buffer.subarray(0, headerEnd).toString('ascii');
        const match = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(headerEnd + sepLen);
          continue;
        }
        const contentLen = Number(match[1]);
        const bodyStart = headerEnd + sepLen;
        if (buffer.length < bodyStart + contentLen) break;

        const body = buffer.subarray(bodyStart, bodyStart + contentLen).toString('utf8');
        buffer = buffer.subarray(bodyStart + contentLen);
        processFrame(body, true);
        continue;
      }

      const nlIdx = buffer.indexOf('\n');
      if (nlIdx === -1) break;
      const line = buffer.subarray(0, nlIdx).toString('utf8').trim();
      buffer = buffer.subarray(nlIdx + 1);
      if (line) {
        processFrame(line, false);
      }
    }
  };

  return new Promise((resolve) => {
    process.stdin.on('data', (chunk) => {
      const chunkBuf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
      buffer = Buffer.concat([buffer, chunkBuf]);
      drainBuffer();
    });

    process.stdin.on('end', () => {
      if (buffer.length > 0) {
        const trailing = buffer.toString('utf8').trim();
        buffer = Buffer.alloc(0);
        if (trailing && trailing.startsWith('{')) {
          processFrame(trailing, false);
        }
      }
      pending.then(() => resolve());
    });
  });
}
