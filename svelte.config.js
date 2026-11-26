import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	kit: {
		adapter: adapter(),
		// Enforced in hooks.server.ts instead, with an exemption for one-click unsubscribe.
		csrf: { trustedOrigins: ['*'] },
		serviceWorker: { register: false }
	}
};

export default config;
