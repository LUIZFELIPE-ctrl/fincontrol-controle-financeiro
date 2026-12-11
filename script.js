'use strict';

const STORAGE_KEY = 'fincontrol.transactions.v1';
const THEME_STORAGE_KEY = 'fincontrol.theme.v1';

const CHART_COLORS = [
  '#2563eb',
  '#ef4444',
  '#f59e0b',
  '#10b981',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#6366f1',
  '#64748b',
];

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const state = {
  transactions: [],
  activeFilter: 'all',
  expensesChart: null,
};

const elements = {
  themeToggle: document.getElementById('theme-toggle'),
  themeToggleLabel: document.getElementById('theme-toggle-label'),
  form: document.getElementById('transaction-form'),
  descriptionInput: document.getElementById('description'),
  amountInput: document.getElementById('amount'),
  dateInput: document.getElementById('date'),
  categorySelect: document.getElementById('category'),
  formError: document.getElementById('form-error'),
  totalIncome: document.getElementById('total-income'),
  totalExpense: document.getElementById('total-expense'),
  currentBalance: document.getElementById('current-balance'),
  transactionList: document.getElementById('transaction-list'),
  transactionsCount: document.getElementById('transactions-count'),
  emptyState: document.getElementById('empty-state'),
  filterButtons: document.querySelectorAll('.filter-btn'),
  loadSampleBtn: document.getElementById('load-sample-btn'),
  chartWrapper: document.getElementById('chart-wrapper'),
  expensesChartCanvas: document.getElementById('expenses-chart'),
  chartEmptyState: document.getElementById('chart-empty-state'),
  chartTotalExpenses: document.getElementById('chart-total-expenses'),
};

function getInitialTheme() {
  try {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      return savedTheme;
    }
  } catch {
    // Ignora erro caso localStorage esteja indisponível
  }

  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');

  if (elements.themeToggle) {
    elements.themeToggle.setAttribute('aria-pressed', String(isDark));
    elements.themeToggle.setAttribute(
      'aria-label',
      isDark ? 'Ativar modo claro' : 'Ativar modo escuro'
    );
  }
  if (elements.themeToggleLabel) {
    elements.themeToggleLabel.textContent = isDark ? 'Modo Claro' : 'Modo Escuro';
  }

  try {
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  } catch {
    // Ignora erro caso localStorage esteja indisponível
  }

  if (state.expensesChart) {
    renderExpensesChart();
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

function getChartThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  return {
    borderColor: styles.getPropertyValue('--bg-surface').trim() || '#ffffff',
    legendColor: styles.getPropertyValue('--text-secondary').trim() || '#334155',
  };
}

/**
 * Retorna a data atual no formato YYYY-MM-DD considerando o fuso horário local.
 */
function getTodayIsoDate() {
  return getDateOffsetIso(0);
}

/**
 * Converte uma data YYYY-MM-DD para DD/MM/AAAA sem deslocamento de fuso horário.
 */
function formatDatePtBr(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate || '';
  }
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

function formatCurrency(value) {
  return currencyFormatter.format(value);
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.description === 'string' &&
        typeof item.amount === 'number' &&
        Number.isFinite(item.amount) &&
        (item.type === 'entrada' || item.type === 'saida') &&
        typeof item.category === 'string' &&
        typeof item.date === 'string'
    );
  } catch {
    return [];
  }
}

function saveTransactions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.transactions));
  } catch {
    // Ignora erros de armazenamento caso o navegador bloqueie localStorage
  }
}

function calculateSummary(transactions) {
  return transactions.reduce(
    (acc, transaction) => {
      if (transaction.type === 'entrada') {
        acc.income += transaction.amount;
      } else {
        acc.expense += transaction.amount;
      }
      acc.balance = acc.income - acc.expense;
      return acc;
    },
    { income: 0, expense: 0, balance: 0 }
  );
}

function renderSummary() {
  const { income, expense, balance } = calculateSummary(state.transactions);

  elements.totalIncome.textContent = formatCurrency(income);
  elements.totalExpense.textContent = formatCurrency(expense);
  elements.currentBalance.textContent = formatCurrency(balance);

  elements.currentBalance.classList.remove('is-positive', 'is-negative');
  if (balance > 0) {
    elements.currentBalance.classList.add('is-positive');
  } else if (balance < 0) {
    elements.currentBalance.classList.add('is-negative');
  }
}

function getFilteredTransactions() {
  const sorted = [...state.transactions].sort((a, b) => {
    if (a.date !== b.date) {
      return b.date.localeCompare(a.date);
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  if (state.activeFilter === 'all') {
    return sorted;
  }
  return sorted.filter((item) => item.type === state.activeFilter);
}

function createTransactionElement(transaction) {
  const isIncome = transaction.type === 'entrada';

  const listItem = document.createElement('li');
  listItem.className = `transaction-item ${isIncome ? 'is-income' : 'is-expense'}`;

  const infoDiv = document.createElement('div');
  infoDiv.className = 'transaction-info';

  const descParagraph = document.createElement('p');
  descParagraph.className = 'transaction-description';
  descParagraph.textContent = transaction.description;

  const metaDiv = document.createElement('div');
  metaDiv.className = 'transaction-meta';

  const categorySpan = document.createElement('span');
  categorySpan.className = 'category-tag';
  categorySpan.textContent = transaction.category;

  const typeSpan = document.createElement('span');
  typeSpan.className = `type-badge ${isIncome ? 'is-income' : 'is-expense'}`;
  typeSpan.textContent = isIncome ? 'Entrada' : 'Saída';

  const dateSpan = document.createElement('span');
  dateSpan.textContent = formatDatePtBr(transaction.date);

  metaDiv.append(categorySpan, typeSpan, dateSpan);
  infoDiv.append(descParagraph, metaDiv);

  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'transaction-actions';

  const amountSpan = document.createElement('span');
  amountSpan.className = `transaction-amount ${isIncome ? 'is-income' : 'is-expense'}`;
  const prefix = isIncome ? '+ ' : '- ';
  amountSpan.textContent = `${prefix}${formatCurrency(transaction.amount)}`;

  const deleteButton = document.createElement('button');
  deleteButton.type = 'button';
  deleteButton.className = 'btn-delete';
  deleteButton.textContent = 'Excluir';
  deleteButton.setAttribute('aria-label', `Excluir transação ${transaction.description}`);
  deleteButton.addEventListener('click', () => deleteTransaction(transaction.id));

  actionsDiv.append(amountSpan, deleteButton);
  listItem.append(infoDiv, actionsDiv);

  return listItem;
}

function renderTransactions() {
  const filtered = getFilteredTransactions();
  const totalCount = filtered.length;

  elements.transactionsCount.textContent =
    totalCount === 1 ? '1 transação' : `${totalCount} transações`;

  elements.transactionList.replaceChildren();

  if (totalCount === 0) {
    elements.emptyState.classList.add('is-visible');
    return;
  }

  elements.emptyState.classList.remove('is-visible');
  const fragment = document.createDocumentFragment();
  filtered.forEach((transaction) => {
    fragment.appendChild(createTransactionElement(transaction));
  });
  elements.transactionList.appendChild(fragment);
}

function groupExpensesByCategory(transactions) {
  const totalsByCategory = new Map();

  transactions.forEach((transaction) => {
    if (transaction.type !== 'saida') return;
    const current = totalsByCategory.get(transaction.category) || 0;
    totalsByCategory.set(transaction.category, current + transaction.amount);
  });

  return Array.from(totalsByCategory.entries()).sort((a, b) => b[1] - a[1]);
}

function destroyExpensesChart() {
  if (state.expensesChart) {
    state.expensesChart.destroy();
    state.expensesChart = null;
  }
}

function showChartEmptyState(title, subtitle) {
  destroyExpensesChart();
  elements.chartWrapper.classList.add('is-hidden');
  elements.chartEmptyState.classList.add('is-visible');
  const titleEl = elements.chartEmptyState.querySelector('.empty-title');
  const subtitleEl = elements.chartEmptyState.querySelector('.empty-subtitle');
  if (titleEl) titleEl.textContent = title;
  if (subtitleEl) subtitleEl.textContent = subtitle;
}

function renderExpensesChart() {
  const entries = groupExpensesByCategory(state.transactions);
  const totalExpenses = entries.reduce((sum, [, amount]) => sum + amount, 0);

  if (entries.length === 0) {
    elements.chartTotalExpenses.textContent = '';
    showChartEmptyState(
      'Sem gastos para exibir',
      'Cadastre ao menos uma saída para visualizar a distribuição por categoria.'
    );
    return;
  }

  elements.chartTotalExpenses.textContent = `Total em saídas: ${formatCurrency(totalExpenses)}`;

  if (typeof Chart === 'undefined') {
    showChartEmptyState(
      'Não foi possível carregar o gráfico',
      'Verifique a conexão com a internet para carregar o Chart.js.'
    );
    return;
  }

  elements.chartEmptyState.classList.remove('is-visible');
  elements.chartWrapper.classList.remove('is-hidden');

  const labels = entries.map(([category]) => category);
  const data = entries.map(([, amount]) => Math.round(amount * 100) / 100);
  const backgroundColors = labels.map((_, index) => CHART_COLORS[index % CHART_COLORS.length]);
  const { borderColor, legendColor } = getChartThemeColors();

  if (state.expensesChart) {
    state.expensesChart.data.labels = labels;
    state.expensesChart.data.datasets[0].data = data;
    state.expensesChart.data.datasets[0].backgroundColor = backgroundColors;
    state.expensesChart.data.datasets[0].borderColor = borderColor;
    state.expensesChart.options.plugins.legend.labels.color = legendColor;
    state.expensesChart.update();
    return;
  }

  state.expensesChart = new Chart(elements.expensesChartCanvas, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [
        {
          data,
          backgroundColor: backgroundColors,
          borderColor,
          borderWidth: 2,
          hoverOffset: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            usePointStyle: true,
            pointStyle: 'circle',
            padding: 16,
            color: legendColor,
            font: {
              size: 12,
              weight: '600',
            },
          },
        },
        tooltip: {
          callbacks: {
            label(context) {
              const value = context.parsed || 0;
              const currentTotal = context.dataset.data.reduce((sum, item) => sum + item, 0);
              const percentage = currentTotal > 0 ? ((value / currentTotal) * 100).toFixed(1) : '0.0';
              return ` ${context.label}: ${formatCurrency(value)} (${percentage}%)`;
            },
          },
        },
      },
    },
  });
}

function renderApp() {
  renderSummary();
  renderTransactions();
  renderExpensesChart();
}

function showFormError(message, invalidField) {
  elements.formError.textContent = message;
  if (invalidField) {
    invalidField.classList.add('is-invalid');
    invalidField.setAttribute('aria-invalid', 'true');
    invalidField.focus();
  }
}

function clearFormError() {
  elements.formError.textContent = '';
  [
    elements.descriptionInput,
    elements.amountInput,
    elements.dateInput,
    elements.categorySelect,
  ].forEach((field) => {
    if (field) {
      field.classList.remove('is-invalid');
      field.removeAttribute('aria-invalid');
    }
  });
}

function readFormTransaction() {
  const description = elements.descriptionInput.value.trim();
  const rawAmount = elements.amountInput.value.trim().replace(',', '.');
  const amount = Number.parseFloat(rawAmount);
  const date = elements.dateInput.value;
  const category = elements.categorySelect.value;
  const checkedType = elements.form.querySelector('input[name="type"]:checked');
  const type = checkedType ? checkedType.value : '';

  if (!description) {
    return {
      error: 'Por favor, informe uma descrição para a transação antes de continuar.',
      field: elements.descriptionInput,
    };
  }
  if (!rawAmount || !Number.isFinite(amount) || amount <= 0) {
    return {
      error: 'Informe um valor válido e maior que zero (ex.: 45,90).',
      field: elements.amountInput,
    };
  }
  if (!date) {
    return {
      error: 'Por favor, selecione a data da transação.',
      field: elements.dateInput,
    };
  }
  if (type !== 'entrada' && type !== 'saida') {
    return {
      error: 'Selecione o tipo da transação (Entrada ou Saída).',
    };
  }
  if (!category) {
    return {
      error: 'Por favor, selecione uma categoria para a transação.',
      field: elements.categorySelect,
    };
  }

  return {
    transaction: {
      id: generateId(),
      description,
      amount: Math.round(amount * 100) / 100,
      type,
      category,
      date,
      createdAt: Date.now(),
    },
  };
}

function handleFormSubmit(event) {
  event.preventDefault();
  clearFormError();

  const result = readFormTransaction();
  if (result.error) {
    showFormError(result.error, result.field);
    return;
  }

  state.transactions.push(result.transaction);
  saveTransactions();
  renderApp();

  elements.descriptionInput.value = '';
  elements.amountInput.value = '';
  elements.dateInput.value = getTodayIsoDate();
  elements.descriptionInput.focus();
}

function deleteTransaction(id) {
  state.transactions = state.transactions.filter((item) => item.id !== id);
  saveTransactions();
  renderApp();
}

function getDateOffsetIso(daysAgo) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildSampleTransactions() {
  const baseTimestamp = Date.now();
  return [
    {
      id: 'sample-salario',
      description: 'Salário Mensal',
      amount: 5200,
      type: 'entrada',
      category: 'Salário',
      date: getDateOffsetIso(5),
      createdAt: baseTimestamp - 6,
    },
    {
      id: 'sample-freelance',
      description: 'Projeto Freelance de Design',
      amount: 1450,
      type: 'entrada',
      category: 'Freelance',
      date: getDateOffsetIso(2),
      createdAt: baseTimestamp - 5,
    },
    {
      id: 'sample-aluguel',
      description: 'Aluguel do Apartamento',
      amount: 1800,
      type: 'saida',
      category: 'Moradia',
      date: getDateOffsetIso(4),
      createdAt: baseTimestamp - 4,
    },
    {
      id: 'sample-supermercado',
      description: 'Supermercado do Mês',
      amount: 780.5,
      type: 'saida',
      category: 'Alimentação',
      date: getDateOffsetIso(3),
      createdAt: baseTimestamp - 3,
    },
    {
      id: 'sample-transporte',
      description: 'Combustível e Transporte',
      amount: 320,
      type: 'saida',
      category: 'Transporte',
      date: getDateOffsetIso(2),
      createdAt: baseTimestamp - 2,
    },
    {
      id: 'sample-lazer',
      description: 'Cinema e Jantar',
      amount: 240,
      type: 'saida',
      category: 'Lazer',
      date: getDateOffsetIso(1),
      createdAt: baseTimestamp - 1,
    },
    {
      id: 'sample-saude',
      description: 'Farmácia e Consulta',
      amount: 195,
      type: 'saida',
      category: 'Saúde',
      date: getDateOffsetIso(0),
      createdAt: baseTimestamp,
    },
  ];
}

function setActiveFilter(filterValue) {
  state.activeFilter = filterValue || 'all';
  elements.filterButtons.forEach((btn) => {
    btn.classList.toggle('active', (btn.dataset.filter || 'all') === state.activeFilter);
  });
}

function loadSampleTransactions() {
  const samples = buildSampleTransactions();
  const sampleIds = new Set(samples.map((item) => item.id));
  const userTransactions = state.transactions.filter((item) => !sampleIds.has(item.id));

  state.transactions = [...userTransactions, ...samples];
  setActiveFilter('all');
  saveTransactions();
  clearFormError();
  renderApp();
}

function handleFilterClick(button) {
  setActiveFilter(button.dataset.filter || 'all');
  renderTransactions();
}

function init() {
  applyTheme(getInitialTheme());
  state.transactions = loadTransactions();
  elements.dateInput.value = getTodayIsoDate();

  if (elements.themeToggle) {
    elements.themeToggle.addEventListener('click', toggleTheme);
  }
  if (elements.loadSampleBtn) {
    elements.loadSampleBtn.addEventListener('click', loadSampleTransactions);
  }
  elements.form.addEventListener('submit', handleFormSubmit);
  elements.form.addEventListener('input', clearFormError);
  elements.form.addEventListener('change', clearFormError);

  elements.filterButtons.forEach((button) => {
    button.addEventListener('click', () => handleFilterClick(button));
  });

  renderApp();
}

init();
