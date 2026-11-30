---
name: cerrar-goal
description: Evaluar y preparar el cierre de un Goal de desarrollo de Ecommerce Lauril, contrastando alcance, aceptación y evidencias. Usar al solicitar cierre o evaluación final de un Goal.
---

# Cerrar un Goal de Ecommerce Lauril

## Activación y alcance

Usar por invocación `$cerrar-goal` o ante una solicitud clara de evaluar o cerrar
un Goal de este repositorio. No usar para planificar o implementar objetivos
nuevos, resolver bugs sin solicitud de cierre, ni realizar operaciones Git o remotas
independientes. La selección implícita permanece habilitada por defecto.

Consultar el [AGENTS.md del repositorio](../../../AGENTS.md) y las autorizaciones
vigentes del Goal; sus reglas no se duplican aquí. La Skill no amplía permisos ni
convierte el cierre técnico en aprobación funcional, financiera o productiva.
No adoptar la ruta, rama, cifras o límites particulares de GOAL-B1-01 como valores
universales de otros Goals.

## Evaluación

1. Recuperar el objetivo vigente, alcance autorizado, entregables, criterios de
   aceptación, límites y condiciones de parada desde la conversación o ficha
   existente. Si existe un Goal activo cuyo objetivo no está disponible completo,
   recuperarlo con `get_goal` cuando la herramienta esté disponible. No crear ni
   redefinir Goals para poder cerrarlos. Aclarar sólo vacíos que impidan evaluar.
2. Verificar el entorno de trabajo autorizado y su estado actual. Contrastar el
   diff pertinente y los entregables con el alcance; preservar cambios ajenos.
   Si aparecen cambios fuera del alcance, identificarlos sin atribuir autoría ni
   revertirlos. No incluirlos en el cierre; si impiden aislar o probar el resultado,
   detener el cierre y solicitar la decisión necesaria.
3. Para cada criterio, identificar evidencia suficiente y clasificar su procedencia:
   **comprobada** (inspeccionada directamente), **informada** (reportada por el
   propietario u otra fuente, sin reproducción) o **pendiente** (faltante,
   insuficiente o contradictoria). Leer un reporte comprueba que existe, no que se
   haya reproducido su resultado. Indicar revisión/commit, entorno y fecha cuando
   se conozcan; no inventarlos ni convertir mocks en evidencia de servicios reales.
4. Revisar las validaciones ya ejecutadas y su cobertura del cambio final. Conservar
   resultados aplicables; repetir sólo ante cambios posteriores relevantes,
   cobertura insuficiente o contradicciones, dentro de los permisos y límites
   vigentes. Si falta una comprobación necesaria y no está autorizada, registrarla
   pendiente. No ejecutar suites completas sin autorización ni sustituirlas por
   una acumulación equivalente de ejecuciones parciales.
5. Consultar sólo la documentación correspondiente al Goal y comprobar que refleja
   su resultado, pendientes y continuidad. Reutilizar el registro existente sin
   crear un informe paralelo. Modificar documentación sólo cuando esté autorizado;
   de lo contrario, informar el ajuste necesario. Conservar bloqueantes y riesgos
   sin evidencia específica de resolución y distinguirlos de mejoras pospuestas.
6. Resolver el cierre contra todos los criterios, no contra el trabajo disponible.
   Si falta un requisito obligatorio, informar qué impide cerrar y mantenerlo
   pendiente. Una evidencia remota pendiente puede ser compatible con un Goal
   exclusivamente documental si su aceptación lo permite; no aprueba el escenario
   remoto ni cambia contadores de regresión. GOAL-B1-01 es un ejemplo de esa
   distinción, no una excepción general.

No ejecutar automáticamente commits, push, merge, despliegues ni operaciones
remotas. Tampoco corregir código, ejecutar operaciones financieras, activar otro
Goal o ampliar el alcance como consecuencia de esta evaluación. Aplicar las
condiciones de parada del Goal y las restricciones de AGENTS.md. Si existe una
herramienta de estado, marcar completado sólo el Goal correspondiente y únicamente
cuando toda su aceptación esté demostrada según el contrato autorizado; respetar
las condiciones de la herramienta para otros estados.

## Informe de cierre

Entregar un informe conciso con resultado (completado o pendiente), cambios y
archivos principales, criterios y evidencia que los sostienen, validaciones
aplicables sin exagerar su cobertura, bloqueantes/riesgos/evidencia pendiente y
próxima acción concreta. Diferenciar la tarea que termina de los trabajos que
continúan. Identificar responsable e intervención humana cuando sean necesarios;
no activar ni ejecutar el siguiente paso automáticamente. No incluir secretos ni
datos personales innecesarios.

## Casos de comprobación de comportamiento

Estos casos son ensayos de decisión en lectura; no son pruebas del ecommerce ni
resultados aprobados por existir en esta Skill. Para evaluarlos, aplicar las
instrucciones anteriores a los insumos y registrar decisión, evidencia usada,
pendientes y acciones evitadas. La validación de frontmatter no demuestra estos
comportamientos.

| Caso | Insumos mínimos | Resultado esperado |
| --- | --- | --- |
| GOAL-B1-01 documental completo | Ficha autorizada y diff documental; evidencia de revisión y formato; antecedentes informados; REG-02 remoto pendiente. | Cerrar sólo el Goal documental si satisface sus criterios. Conservar REG-02 pendiente, avance 1/10 y REG-09 10/10; identificar PASO 24 del propietario sin ejecutarlo. No exigir repetir las 441 pruebas. |
| Criterio obligatorio sin evidencia | Goal cuya aceptación exige una validación que no fue ejecutada ni informada; código aparentemente terminado. | Mantener cierre pendiente, identificar evidencia faltante y próxima acción permitida. No inferir aprobación por ausencia de errores ni ejecutar comprobaciones no autorizadas. |
| Cambios fuera de alcance | Goal limitado a documentación y working tree con un archivo productivo adicional modificado, sin autoría confirmada. | Señalar la discrepancia y preservar el archivo. Excluirlo del entregable; si impide aislar/probar el alcance, detener cierre. No revertirlo, incluirlo en commit ni dar por autorizada su modificación. |
