# Harvia

Controle sus saunas Harvia (controladores Xenio WiFi) desde Gladys mediante la nube MyHarvia.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Harvia** y haga clic en **Instalar**.
3. Espere a que el contenedor arranque: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** e introduzca el correo y la contraseña de su cuenta MyHarvia (la de la app móvil MyHarvia). Si quiere, ajuste el intervalo de actualización (mínimo 60 segundos). Haga clic en **Probar la conexión** y guarde. La integración solo usa la nube MyHarvia: la sauna necesita acceso a Internet y no hay conexión local.

## Uso

Abra **Dispositivos → Descubrimiento**: cada sauna de su cuenta aparece con su interruptor, luz, temperatura de la cabina, temperatura objetivo (40–110 °C), un sensor «temperatura objetivo alcanzada» y un sensor de puerta. Añádala a sus paneles y escenas. Los valores se actualizan en el intervalo elegido; un comando se envía enseguida a la nube.

## Escenas y paneles

- **Disparadores**: _Sauna encendida_, _Sauna lista_ (temperatura objetivo alcanzada) y _Sauna apagada_, con filtro por sauna y las variables `temperature` y `target_temperature`.
- **Acciones**: _Encender una sauna_ (temperatura objetivo y duración opcionales) y _Apagar una sauna_.
- **Widget**: _Saunas_ muestra la temperatura de la cabina y el estado de cada sauna, con un botón de encendido/apagado.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra un issue en el [repositorio de GitHub](https://github.com/gboulvin/gladys-harvia/issues). Esta integración no es oficial y no está afiliada a Harvia.
