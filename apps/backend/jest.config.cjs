/** @type {import('jest').Config} */
module.exports = {
    rootDir: '.',
    testEnvironment: 'node',
    testRegex: 'test/.*\\.spec\\.ts$',
    moduleFileExtensions: ['ts', 'js', 'json'],
    transform: {
        '^.+\\.ts$': [
            'ts-jest',
            {
                tsconfig: '<rootDir>/tsconfig.spec.json',
            },
        ],
    },
    moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/src/$1',
        '^@webshop/contracts$': '<rootDir>/../../packages/contracts/src/index.ts',
        '^@webshop/shared-utils$': '<rootDir>/../../packages/shared-utils/src/index.ts',
    },
};
