/**
 * soli/menu-link sits in the site-wide mega menu, so whatever it resolves is
 * shown to every visitor. It may only link to published, publicly viewable
 * posts of the allow-listed post types (page and post by default).
 */

const { test, expect } = require('@playwright/test');
const { loginAsAdmin, createPage, expectNoPhpErrors } = require('./helpers');

function menuLink(attributes) {
	return `<!-- wp:soli/menu-link ${JSON.stringify(attributes)} /-->`;
}

async function create(page, path, data) {
	return page.evaluate(
		({ restPath, payload }) => window.wp.apiFetch({ path: restPath, method: 'POST', data: payload }),
		{ restPath: path, payload: { status: 'publish', ...data } }
	);
}

/** The block's raw server markup, read before the browser repairs any unclosed tag. */
async function rawMenuLinkMarkup(page, url) {
	const html = await (await page.request.get(url)).text();
	const match = html.match(/<div[^>]*class="[^"]*soli-menu-link[^"]*"[^>]*>([\s\S]*?)<\/div>/);
	expect(match, `no soli-menu-link wrapper in ${url}`).not.toBeNull();
	return match[1].replace(/\s+/g, ' ').trim();
}

test.describe('Menu link targets', () => {
	test.beforeEach(async ({ page }) => {
		await loginAsAdmin(page);
		await page.goto('/wp-admin/');
	});

	test('links to a published page and a published post', async ({ page }) => {
		const target = await createPage(page, { title: 'Agenda (menu link)' });
		const post = await create(page, '/wp/v2/posts', { title: 'Nieuws (menu link)' });

		const host = await createPage(page, {
			title: 'Menu link allowed targets',
			content:
				menuLink({ linkType: 'page', postType: 'page', postId: target.id }) +
				menuLink({ linkType: 'post', postType: 'post', postId: post.id }),
		});

		await page.goto(host.link);

		const links = page.locator('.soli-menu-link a');
		await expect(links).toHaveCount(2);
		await expect(links.nth(0)).toHaveText('Agenda (menu link)');
		await expect(links.nth(0)).toHaveAttribute('href', target.link);
		await expect(links.nth(1)).toHaveText('Nieuws (menu link)');
		await expect(links.nth(1)).toHaveAttribute('href', post.link);
	});

	test('renders nothing for a post type that is not viewable', async ({ page }) => {
		// wp_block is published but not viewable: a reusable pattern, never a page.
		const pattern = await create(page, '/wp/v2/blocks', {
			title: 'Secret pattern title',
			content: '<!-- wp:paragraph --><p>x</p><!-- /wp:paragraph -->',
		});

		const host = await createPage(page, {
			title: 'Menu link non-viewable target',
			content: menuLink({ linkType: 'page', postType: 'wp_block', postId: pattern.id }),
		});

		await page.goto(host.link);

		await expect(page.locator('.soli-menu-link')).toHaveCount(0);
		await expect(page.locator('body')).not.toContainText('Secret pattern title');
	});

	test('renders nothing for a public post type that is not allow-listed', async ({ page }) => {
		// Registered by e2e/fixtures/mu-plugins/members-post-type.php, standing in for
		// the members-only types sibling plugins register as public.
		const members = await create(page, '/wp/v2/soli-test-members', {
			title: 'Members only title',
		});

		const host = await createPage(page, {
			title: 'Menu link members target',
			content: menuLink({ linkType: 'page', postType: 'soli_test_members', postId: members.id }),
		});

		await page.goto(host.link);

		await expect(page.locator('.soli-menu-link')).toHaveCount(0);
		await expect(page.locator('body')).not.toContainText('Members only title');
	});

	test('renders nothing for a private page', async ({ page }) => {
		const hidden = await createPage(page, { title: 'Private board page', status: 'private' });

		const host = await createPage(page, {
			title: 'Menu link private target',
			content: menuLink({ linkType: 'page', postType: 'page', postId: hidden.id }),
		});

		await page.goto(host.link);

		await expect(page.locator('.soli-menu-link')).toHaveCount(0);
		await expect(page.locator('body')).not.toContainText('Private board page');
	});
});

test.describe('Menu link element', () => {
	test.beforeEach(async ({ page }) => {
		await loginAsAdmin(page);
		await page.goto('/wp-admin/');
	});

	test('the h3 variant wraps the link in a closed heading', async ({ page }) => {
		const host = await createPage(page, {
			title: 'Menu link h3',
			content: menuLink({ linkType: 'custom', url: 'https://soli.nl/agenda', label: 'Agenda', tagName: 'h3' }),
		});

		const markup = await rawMenuLinkMarkup(page, host.link);
		expect(markup).toMatch(/^<h3> ?<a [^>]*> ?Agenda ?<\/a> ?<\/h3>$/);
		expectNoPhpErrors(markup, 'the h3 menu link');
	});

	test('the b variant bolds the label without a heading', async ({ page }) => {
		const host = await createPage(page, {
			title: 'Menu link b',
			content: menuLink({ linkType: 'custom', url: 'https://soli.nl/agenda', label: 'Agenda', tagName: 'b' }),
		});

		const markup = await rawMenuLinkMarkup(page, host.link);
		expect(markup).toMatch(/^<a [^>]*> ?<b> ?Agenda ?<\/b> ?<\/a>$/);
		expect(markup).not.toContain('h3');
	});
});

test.describe('Direct requests to plugin files', () => {
	test('every PHP file exits quietly outside WordPress', async ({ page }) => {
		await loginAsAdmin(page);
		await page.goto('/wp-admin/');

		const plugins = await page.evaluate(() => window.wp.apiFetch({ path: '/wp/v2/plugins' }));
		const own = plugins.find((p) => p.plugin.endsWith('/soli-menu-blocks-plugin'));
		expect(own, 'plugin not found through the REST API').toBeTruthy();
		const dir = own.plugin.split('/')[0];

		for (const file of [
			'soli-menu-blocks-plugin.php',
			'inc/blocks.php',
			'build/menu-link/render.php',
			'build/random-descendant-card/render.php',
		]) {
			const response = await page.request.get(`/wp-content/plugins/${dir}/${file}`);
			const body = await response.text();
			expect(response.status(), `${file} status`).toBe(200);
			expect(body.trim(), `${file} body`).toBe('');
		}
	});
});
