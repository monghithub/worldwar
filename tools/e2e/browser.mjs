export const launchOptions = {
  channel: 'chrome',
  headless: true,
  // En la CI no hay tarjeta gráfica: dibuja el procesador
  args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=vulkan', '--enable-features=Vulkan'],
};
