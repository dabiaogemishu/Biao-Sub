import { parseJson } from '../core/model.js';
import { contentDisposition, profileTitleValue, profileUpdateInterval, profileWebPageUrl, resolveFormat, withYamlPreamble } from '../output/build.js';
import { buildGroupOutput } from '../output/render.js';
import { GENERIC_SUBSCRIBE_ERROR } from '../safe-error.js';

export function registerOutputRoutes(app) {
    app.get('/g/:token', async (c) => {
        const token = c.req.param('token');
        const format = resolveFormat(c.req.query('format'), c.req.header('User-Agent'));
        const group = await c.env.DB.prepare('SELECT * FROM groups WHERE token = ? AND status = 1').bind(token).first();
        if (!group) return c.text('订阅不存在', 404);
        const touch = c.env.DB.prepare(
            "UPDATE groups SET access_count = COALESCE(access_count, 0) + 1, last_accessed = datetime('now') WHERE token = ?"
        ).bind(token).run();
        if (c.executionCtx) c.executionCtx.waitUntil(touch);
        else await touch;

        const clashConfig = parseJson(group.clash_config, {});
        let built;
        try {
            built = await buildGroupOutput(c.env.DB, group);
        } catch {
            return c.text(GENERIC_SUBSCRIBE_ERROR, 500);
        }
        const extension = format === 'base64' ? 'txt' : format === 'singbox' ? 'json' : 'yaml';
        const interval = profileUpdateInterval(clashConfig);
        const pageUrl = profileWebPageUrl(c.req.url);
        c.header('Content-Disposition', contentDisposition(group.name, extension));
        c.header('Profile-Title', profileTitleValue(group.name));
        c.header('Profile-Update-Interval', String(interval));
        if (pageUrl) c.header('Profile-Web-Page-Url', pageUrl);
        if (built.userinfo) c.header('Subscription-Userinfo', built.userinfo);
        if (format === 'base64') {
            return c.text(built.base64 || '', 200, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        if (format === 'singbox') {
            return c.text(built.singbox || '', 200, { 'Content-Type': 'application/json; charset=utf-8' });
        }
        const yamlMeta = { title: group.name, interval, userinfo: built.userinfo, pageUrl };
        if (format === 'list') {
            return c.text(withYamlPreamble(built.list, yamlMeta), 200, { 'Content-Type': 'text/yaml; charset=utf-8' });
        }
        const save = c.env.DB.prepare('UPDATE groups SET cached_yaml = ? WHERE id = ?').bind(built.clash || '', group.id).run();
        if (c.executionCtx) c.executionCtx.waitUntil(save);
        else await save;
        return c.text(withYamlPreamble(built.clash, yamlMeta), 200, { 'Content-Type': 'text/yaml; charset=utf-8' });
    });
}
