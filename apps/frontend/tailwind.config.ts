import type { Config } from 'tailwindcss';

const config: Config = {
    // Disable preflight so Tailwind utilities coexist peacefully with legacy Bootstrap & Julie CSS
    corePlugins: {
        preflight: false,
    },
    content: ['./src/**/*.{ts,tsx}'],
    theme: {
        extend: {
            colors: {
                julie: {
                    coral: '#f76b6a',
                    coralHover: '#f32321',
                    dark: '#343434',
                    muted: '#8a8a8a',
                    surface: '#f6f7f8',
                },
                admin: {
                    primary: '#605daf',
                    success: '#00b960',
                    info: '#33cdff',
                    warning: '#f8c955',
                    danger: '#f96e5b',
                },
            },
        },
    },
    plugins: [],
};

export default config;
