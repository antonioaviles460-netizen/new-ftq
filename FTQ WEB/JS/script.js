// -----------------------------------------------------------
//   F T Q   P R O   -   B O M   I N T E L L I G E N C E
//   Versión 4.0 - Con búsqueda contextual de componentes
// -----------------------------------------------------------

const STORAGE_KEY = 'ftq_registros_v4';
const BOM_DATA_URL = 'ftq_bom_data.json';

let registros = [];
let bomData = null;
let myChart = null;
let filtrosActuales = {
  fechaInicio: '',
  fechaFin: '',
  linea: 'TODAS'
};

// -----------------------------------------------------------
//   I N I C I A L I Z A C I Ó N
// -----------------------------------------------------------
document.addEventListener('DOMContentLoaded', async () => {
  try {
    await inicializarApp();
  } catch (error) {
    console.error('Error en inicialización:', error);
    mostrarToast('Error al cargar la aplicación', 'error');
  }
});

async function inicializarApp() {
  document.body.classList.add('loading');
  
  try {
    // 1. Cargar BOM
    await cargarBOMData();
    
    // 2. Cargar registros locales
    cargarRegistrosLocales();
    
    // 3. Configurar fecha y hora
    const fechaInput = document.getElementById('fecha');
    if (fechaInput) fechaInput.valueAsDate = new Date();
    
    const horaInput = document.getElementById('hora');
    if (horaInput) {
      const ahora = new Date();
      horaInput.value = `${ahora.getHours().toString().padStart(2, '0')}:${ahora.getMinutes().toString().padStart(2, '0')}`;
    }
    
    // 4. Configurar event listeners inteligentes
    configurarEventListeners();
    
    // 5. Poblar datalists
    poblarDatalists();
    
    // 6. Poblar filtro de líneas
    poblarFiltroLineas();
    
    // 7. Actualizar dashboard
    actualizarDashboard();
    
    mostrarToast(`✅ Sistema listo - ${bomData?.componentes?.length || 0} componentes`, 'success');
  } catch (error) {
    console.error('Error:', error);
    mostrarToast('Error al inicializar', 'error');
  } finally {
    document.body.classList.remove('loading');
  }
}

async function cargarBOMData() {
  try {
    const response = await fetch(BOM_DATA_URL);
    if (!response.ok) throw new Error('No se pudo cargar BOM');
    bomData = await response.json();
    console.log('📦 BOM cargado:', bomData?.componentes?.length || 0, 'componentes');
  } catch (error) {
    console.warn('Modo offline - sin datos BOM');
    bomData = { componentes: [], cables: [], sugerencias: {} };
  }
}

function cargarRegistrosLocales() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    registros = stored ? JSON.parse(stored) : [];
    
    registros = registros.map(r => ({
      id: r.id ?? Date.now() + Math.random(),
      fecha: r.fecha ?? '',
      hora: r.hora ?? '',
      linea: r.linea ?? '',
      turno: r.turno ?? '',
      tipo: r.tipo ?? 'DEFECT',
      pos_nbr: r.pos_nbr ?? '',
      componente: r.componente ?? '',
      delphi_part: r.delphi_part ?? '',
      cust_part: r.cust_part ?? '',
      cantidad: Math.max(1, r.cantidad ?? 1),
      elemento: r.elemento ?? '',
      problema: r.problema ?? '',
      responsable: r.responsable ?? '',
      prioridad: r.prioridad ?? 'MEDIA',
      notas: r.notas ?? '',
      timestamp: r.timestamp ?? new Date().toISOString()
    }));
  } catch (error) {
    registros = [];
  }
}

// -----------------------------------------------------------
//   E V E N T   L I S T E N E R S
// -----------------------------------------------------------
function configurarEventListeners() {
  const form = document.getElementById('ftqForm');
  if (form) form.addEventListener('submit', onSubmitForm);
  
  const posInput = document.getElementById('pos_nbr');
  if (posInput) {
    posInput.addEventListener('input', debounce(buscarComponentes, 300));
    posInput.addEventListener('blur', completarConPrimeraSugerencia);
  }
  
  const lineaInput = document.getElementById('linea');
  if (lineaInput) {
    lineaInput.addEventListener('change', sugerirPosicionesPorLinea);
  }
  
  ['fInicio', 'fFin', 'fLinea'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => setTimeout(actualizarDashboard, 50));
  });
}

// -----------------------------------------------------------
//   B Ú S Q U E D A   I N T E L I G E N T E
// -----------------------------------------------------------
function buscarComponentes() {
  const posInput = document.getElementById('pos_nbr');
  const container = document.getElementById('sugerencias-componentes');
  
  if (!posInput || !container || !bomData?.componentes) return;
  
  const query = posInput.value.trim().toUpperCase();
  
  if (query.length < 2) {
    container.style.display = 'none';
    return;
  }
  
  // Buscar en componentes
  const resultados = bomData.componentes
    .filter(c => {
      if (!c.pos_nbr) return false;
      const posMatch = c.pos_nbr.toUpperCase().includes(query);
      const descMatch = c.description?.toUpperCase().includes(query);
      const partMatch = c.delphi_part?.toUpperCase().includes(query);
      return posMatch || descMatch || partMatch;
    })
    .slice(0, 8);
  
  if (resultados.length === 0) {
    container.innerHTML = '<div class="sugerencia-item disabled">🔍 No se encontraron componentes</div>';
    container.style.display = 'block';
    return;
  }
  
  container.innerHTML = resultados.map(c => {
    const tipo = determinarTipoComponente(c.description);
    const icono = getIconoTipo(tipo);
    const esExacta = c.pos_nbr?.toUpperCase() === query;
    
    return `
      <div class="sugerencia-item" onclick="seleccionarComponente('${c.pos_nbr || ''}', '${escapeJS(c.description || '')}', '${c.delphi_part || ''}', '${c.cust_part || ''}')">
        <span class="sugerencia-tipo ${tipo}">${icono}</span>
        <span class="sugerencia-pos">${c.pos_nbr || 'N/A'}</span>
        <span class="sugerencia-desc">${truncar(c.description || '', 40)}</span>
        <span class="sugerencia-part">${c.delphi_part || ''}</span>
        ${esExacta ? '<span class="badge-exact">✓</span>' : ''}
      </div>
    `;
  }).join('');
  
  container.style.display = 'block';
}

function determinarTipoComponente(desc) {
  if (!desc) return 'other';
  const d = desc.toUpperCase();
  if (d.includes('CONN')) return 'connector';
  if (d.includes('TERM')) return 'terminal';
  if (d.includes('SEAL')) return 'seal';
  if (d.includes('MOUN') || d.includes('CLIP')) return 'mount';
  if (d.includes('COV')) return 'cover';
  if (d.includes('TAPE')) return 'tape';
  return 'other';
}

function getIconoTipo(tipo) {
  const iconos = {
    'connector': '🔌',
    'terminal': '🔧',
    'seal': '🔄',
    'mount': '📌',
    'cover': '📦',
    'tape': '📏',
    'other': '📋'
  };
  return iconos[tipo] || '📋';
}

function truncar(texto, max) {
  if (!texto) return '';
  return texto.length > max ? texto.substring(0, max) + '…' : texto;
}

function escapeJS(text) {
  if (!text) return '';
  return text.replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

function completarConPrimeraSugerencia() {
  const posInput = document.getElementById('pos_nbr');
  if (!posInput || !bomData?.componentes) return;
  
  const query = posInput.value.trim().toUpperCase();
  if (query.length < 2) return;
  
  const match = bomData.componentes.find(c => 
    c.pos_nbr?.toUpperCase() === query
  );
  
  if (match) {
    seleccionarComponente(
      match.pos_nbr,
      match.description,
      match.delphi_part,
      match.cust_part
    );
  }
}

function sugerirPosicionesPorLinea() {
  const lineaInput = document.getElementById('linea');
  const posInput = document.getElementById('pos_nbr');
  
  if (!lineaInput || !posInput) return;
  
  const linea = lineaInput.value.toLowerCase();
  
  const sugerenciasPorLinea = {
    'ford': ['2A', '2B', '7A', '15A', '40'],
    'tesla': ['40', 'S01A', 'S02A', 'BS1'],
    'stellantis': ['2A', '2B', 'C1', 'C44'],
    'bev': ['15A', '40', '2A', '2B'],
    'p702': ['2A', '2B', 'S01A', '15A'],
  };
  
  for (let [key, valores] of Object.entries(sugerenciasPorLinea)) {
    if (linea.includes(key)) {
      posInput.placeholder = `Ej: ${valores.slice(0, 3).join(', ')}...`;
      break;
    }
  }
}

// -----------------------------------------------------------
//   S E L E C C I Ó N   D E   C O M P O N E N T E
// -----------------------------------------------------------
window.seleccionarComponente = (pos, desc, delphi, cust) => {
  document.getElementById('pos_nbr').value = pos || '';
  document.getElementById('componente').value = desc || '';
  document.getElementById('delphi_part').value = delphi || '';
  document.getElementById('cust_part').value = cust || '';
  
  const container = document.getElementById('sugerencias-componentes');
  if (container) container.style.display = 'none';
  
  if (pos) {
    mostrarToast(`✅ Componente seleccionado: ${pos}`, 'success');
  }
};

// -----------------------------------------------------------
//   F O R M U L A R I O
// -----------------------------------------------------------
function onSubmitForm(e) {
  e.preventDefault();
  
  try {
    const formData = new FormData(e.target);
    
    const nuevoRegistro = {
      id: Date.now(),
      fecha: formData.get('fecha') || new Date().toISOString().split('T')[0],
      hora: formData.get('hora') || new Date().toLocaleTimeString(),
      linea: formData.get('linea')?.trim() || '',
      turno: formData.get('turno')?.trim() || '',
      tipo: formData.get('tipoSelect') || 'DEFECT',
      pos_nbr: formData.get('pos_nbr')?.trim().toUpperCase() || '',
      componente: formData.get('componente')?.trim() || '',
      delphi_part: formData.get('delphi_part')?.trim() || '',
      cust_part: formData.get('cust_part')?.trim() || '',
      cantidad: Math.max(1, parseInt(formData.get('cantidad') || '1', 10)),
      elemento: formData.get('elemento')?.trim() || '',
      problema: formData.get('problema')?.trim() || '',
      responsable: formData.get('responsable')?.trim() || '',
      prioridad: formData.get('prioridad') || 'MEDIA',
      notas: formData.get('notas')?.trim() || '',
      timestamp: new Date().toISOString()
    };
    
    if (!nuevoRegistro.linea) {
      mostrarToast('La línea es obligatoria', 'error');
      return;
    }
    
    registros.push(nuevoRegistro);
    guardarRegistros();
    
    mostrarToast('✅ Registro guardado', 'success');
    
    e.target.reset();
    document.getElementById('fecha').valueAsDate = new Date();
    
    const ahora = new Date();
    document.getElementById('hora').value = 
      `${ahora.getHours().toString().padStart(2, '0')}:${ahora.getMinutes().toString().padStart(2, '0')}`;
    
    actualizarDashboard();
    
  } catch (error) {
    console.error('Error:', error);
    mostrarToast('❌ Error al guardar', 'error');
  }
}

function guardarRegistros() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(registros));
  } catch (error) {
    console.warn('Error guardando en localStorage');
  }
}

// -----------------------------------------------------------
//   D A T A L I S T S
// -----------------------------------------------------------
function poblarDatalists() {
  if (!bomData?.componentes) return;
  
  const posiciones = [...new Set(bomData.componentes
    .map(c => c.pos_nbr)
    .filter(Boolean)
  )].sort();
  
  const descripciones = [...new Set(bomData.componentes
    .map(c => c.description)
    .filter(Boolean)
  )].sort();
  
  const partesDelphi = [...new Set(bomData.componentes
    .map(c => c.delphi_part)
    .filter(Boolean)
  )].sort();
  
  const partesCliente = [...new Set(bomData.componentes
    .map(c => c.cust_part)
    .filter(Boolean)
  )].sort();
  
  const lineas = [...new Set(bomData.componentes
    .map(c => c.cust_item)
    .filter(Boolean)
  )].sort();
  
  poblarDatalist('optPosiciones', posiciones);
  poblarDatalist('optComponentes', descripciones);
  poblarDatalist('optPartesDelphi', partesDelphi);
  poblarDatalist('optPartesCliente', partesCliente);
  poblarDatalist('optLineas', lineas);
}

function poblarDatalist(id, valores) {
  const datalist = document.getElementById(id);
  if (!datalist) return;
  
  datalist.innerHTML = valores
    .filter(v => v && v.trim())
    .slice(0, 500)
    .map(v => `<option value="${escapeHTML(v)}">`)
    .join('');
}

function poblarFiltroLineas() {
  const select = document.getElementById('fLinea');
  if (!select) return;
  
  const lineas = [...new Set([
    ...(bomData?.componentes?.map(c => c.cust_item).filter(Boolean) || []),
    ...registros.map(r => r.linea).filter(Boolean)
  ])].sort();
  
  select.innerHTML = '<option value="TODAS">📋 Todas las Líneas</option>';
  
  lineas.forEach(linea => {
    if (linea && linea !== 'TODAS') {
      select.innerHTML += `<option value="${escapeHTML(linea)}">${escapeHTML(linea)}</option>`;
    }
  });
}

function escapeHTML(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// -----------------------------------------------------------
//   D A S H B O A R D
// -----------------------------------------------------------
function actualizarDashboard() {
  filtrosActuales.fechaInicio = document.getElementById('fInicio')?.value || '';
  filtrosActuales.fechaFin = document.getElementById('fFin')?.value || '';
  filtrosActuales.linea = document.getElementById('fLinea')?.value || 'TODAS';
  
  const filtrados = filtrarRegistros(registros, filtrosActuales);
  
  actualizarEstadisticas(filtrados);
  actualizarGrafica(filtrados);
}

function filtrarRegistros(registros, filtros) {
  return registros.filter(r => {
    if (filtros.fechaInicio && filtros.fechaFin) {
      if (r.fecha < filtros.fechaInicio || r.fecha > filtros.fechaFin) return false;
    }
    if (filtros.linea && filtros.linea !== 'TODAS') {
      if (r.linea !== filtros.linea) return false;
    }
    return true;
  });
}

function actualizarEstadisticas(registrosFiltrados) {
  const total = registrosFiltrados.reduce((sum, r) => sum + (r.cantidad || 0), 0);
  const errores = registrosFiltrados
    .filter(r => r.tipo === 'ERROR' || r.tipo === 'E')
    .reduce((sum, r) => sum + (r.cantidad || 0), 0);
  
  animarNumero('valTotal', total);
  animarNumero('valErrores', errores);
  
  const badge = document.getElementById('totalRegistros');
  if (badge) badge.textContent = `${registrosFiltrados.length} registros`;
}

function animarNumero(id, valorFinal) {
  const el = document.getElementById(id);
  if (!el) return;
  
  const valorActual = parseInt(el.textContent) || 0;
  if (valorActual === valorFinal) return;
  
  let valor = valorActual;
  const incremento = (valorFinal - valorActual) / 30;
  
  function animar() {
    valor += incremento;
    if ((incremento > 0 && valor < valorFinal) || (incremento < 0 && valor > valorFinal)) {
      el.textContent = Math.round(valor);
      requestAnimationFrame(animar);
    } else {
      el.textContent = valorFinal;
    }
  }
  
  requestAnimationFrame(animar);
}

function actualizarGrafica(registrosFiltrados) {
  const canvas = document.getElementById('mainChart');
  if (!canvas) return;
  
  const tipos = {
    'Conectores': registrosFiltrados.filter(r => r.componente?.toUpperCase().includes('CONN')).length,
    'Terminales': registrosFiltrados.filter(r => r.componente?.toUpperCase().includes('TERM')).length,
    'Soportes': registrosFiltrados.filter(r => r.componente?.toUpperCase().includes('MOUN') || r.componente?.toUpperCase().includes('CLIP')).length,
    'Otros': registrosFiltrados.filter(r => !r.componente?.toUpperCase().includes('CONN') && !r.componente?.toUpperCase().includes('TERM')).length
  };
  
  const labels = Object.keys(tipos).filter(k => tipos[k] > 0);
  const values = labels.map(l => tipos[l]);
  
  if (labels.length === 0) {
    labels.push('Sin datos');
    values.push(0);
  }
  
  if (myChart) myChart.destroy();
  
  const ctx = canvas.getContext('2d');
  myChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: 'Incidencias',
        data: values,
        backgroundColor: ['#2fb6ef', '#10b981', '#f59e0b', '#8b5cf6'],
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'top' }
      },
      scales: {
        y: { beginAtZero: true, ticks: { stepSize: 1 } }
      }
    }
  });
}

// -----------------------------------------------------------
//   E X P O R T A C I Ó N
// -----------------------------------------------------------
function exportCSV() {
  try {
    const filtrados = filtrarRegistros(registros, filtrosActuales);
    
    if (filtrados.length === 0) {
      mostrarToast('No hay datos para exportar', 'warning');
      return;
    }
    
    const columnas = ['id', 'fecha', 'hora', 'linea', 'turno', 'tipo', 
                      'pos_nbr', 'componente', 'delphi_part', 'cust_part', 
                      'cantidad', 'elemento', 'problema', 'responsable', 
                      'prioridad', 'notas', 'timestamp'];
    
    const filas = [columnas];
    filtrados.forEach(r => {
      filas.push(columnas.map(col => r[col] ?? ''));
    });
    
    const csv = filas.map(fila => 
      fila.map(celda => {
        const v = (celda ?? '').toString();
        return v.includes(',') ? `"${v.replace(/"/g, '""')}"` : v;
      }).join(',')
    ).join('\n');
    
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FTQ_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    
    mostrarToast(`✅ Exportados ${filtrados.length} registros`, 'success');
  } catch (error) {
    console.error('Error:', error);
    mostrarToast('❌ Error al exportar', 'error');
  }
}

// -----------------------------------------------------------
//   N A V E G A C I Ó N
// -----------------------------------------------------------
function movePage(index) {
  const wrapper = document.getElementById('wrapper');
  if (wrapper) {
    wrapper.style.transform = `translateX(-${index * 100}vw)`;
    setActiveNav(index);
  }
  if (index === 1) setTimeout(actualizarDashboard, 300);
}

function setActiveNav(index) {
  document.querySelectorAll('.nav-btn').forEach((btn, i) => {
    btn.classList.toggle('active', i === index);
  });
}

// -----------------------------------------------------------
//   U T I L I D A D E S
// -----------------------------------------------------------
function mostrarToast(mensaje, tipo = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  
  const toast = document.createElement('div');
  toast.className = `toast ${tipo}`;
  toast.textContent = mensaje;
  container.appendChild(toast);
  
  setTimeout(() => toast.remove(), 3200);
}

function debounce(func, wait) {
  let timeout;
  return function(...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

// Exponer funciones globales
window.movePage = movePage;
window.actualizarTodo = actualizarDashboard;
window.exportCSV = exportCSV;