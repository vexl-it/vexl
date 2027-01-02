import reactConfig from '@vexl-next/eslint-config/react.mjs'

export default [...reactConfig, {ignores: ['android/**', 'ios/**', '.expo/**']}]
