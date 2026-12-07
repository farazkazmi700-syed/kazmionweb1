import { All, Body, Controller, Inject, Req, Res } from '@nestjs/common'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { assistantTools } from '@sellerscope/shared'
import type { Request, Response } from 'express'
import { assistantError } from './assistant.controller.js'
import {
  AssistantTools,
  assistantToolDescriptions,
  assistantToolInputs,
} from './assistant-tools.js'
import { AuthService } from './auth.service.js'
import { CONFIG } from './config.js'
import type { Config } from './config.js'
import { problem } from './http.js'
import { Database } from './infra.js'
import { tokenHash } from './tokens.js'

@Controller('mcp')
export class McpController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly db: Database,
    private readonly auth: AuthService,
    private readonly toolService: AssistantTools,
  ) {}

  @All()
  async handle(
    @Req() req: Request,
    @Res() res: Response,
    @Body() body: unknown,
  ) {
    const origin = req.get('origin')
    if (origin && origin !== this.config.PUBLIC_ORIGIN.origin)
      throw problem(
        403,
        'ORIGIN_MISMATCH',
        'This request came from an unexpected origin.',
      )
    const bearer = /^Bearer (kz_mcp_[A-Za-z0-9_-]{43})$/i.exec(
      req.get('authorization') ?? '',
    )?.[1]
    const access = bearer
      ? await this.db.apiToken.findUnique({
          where: {
            tokenHash: tokenHash(bearer),
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { userId: true, scopes: true },
        })
      : null
    if (!access) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="Kazlytics MCP"')
      throw problem(
        401,
        'MCP_TOKEN_REQUIRED',
        'Use an active Kazlytics connection token.',
      )
    }
    await this.auth.limit('mcp:' + access.userId, 60, 60)
    const server = new McpServer({ name: 'kazlytics', version: '1.0.0' })
    for (const name of assistantTools) {
      if (!access.scopes.includes(name)) continue
      server.registerTool(
        name,
        {
          description: assistantToolDescriptions[name],
          inputSchema: assistantToolInputs[name],
          annotations: { readOnlyHint: true, openWorldHint: true },
        },
        async (args: unknown): Promise<CallToolResult> => {
          try {
            const result = await this.toolService.run(access.userId, name, args)
            return {
              content: [{ type: 'text', text: result.summary }],
              structuredContent: result,
            }
          } catch (error) {
            return {
              isError: true,
              content: [{ type: 'text', text: assistantError(error) }],
            }
          }
        },
      )
    }
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    res.once('close', () => {
      void server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(req, res, body)
  }
}
