
import PumpService from "../services/PumpService.js";
import PumpView from "../views/PumpView.js";
import FeedbackView from "../views/FeedbackView.js";
import ScheduleView from "../views/ScheduleView.js";
import { initializeOcean } from "../views/OceanView.js";
import HistoryView from "../views/HistoryView.js";

export default class AppController {
  constructor(service = new PumpService()) {
    this.service = service;
    this.container = document.getElementById("bombas");
    this.view = new PumpView(this.container);
    this.feedback = new FeedbackView(
      document.getElementById("aviso")
    );

    this.pendentes = new WeakSet();

    this.statusElement = document.getElementById(
      "status-dispositivo"
    );

    this.dispositivoOnline = false;

    this.scheduleContainer = document.getElementById(
  "lista-agendamentos"
);

this.scheduleView = new ScheduleView(
  this.scheduleContainer
);

this.loadSchedules();

this.scheduleContainer.addEventListener(
  "click",
  evento => {
    const botao = evento.target.closest(
      ".excluir-agendamento"
    );

    if (botao) {
      this.removeSchedule(botao);
    }
  }
);

    this.loadPumps();
    this.monitorarDispositivo();

    this.container.addEventListener("submit", evento => {
      evento.preventDefault();
      this.execute(evento.target, true);
    });

    this.container.addEventListener("click", evento => {
      const botao = evento.target.closest(".dosar");

      if (botao) {
        this.execute(botao.form, false);
      }
    });

    this.historyView = new HistoryView(
  document.getElementById("lista-historico")
);

this.historicoInicializado = false;
this.statusDosagens = new Map();

this.monitorarDados();

    initializeOcean();
  }

async atualizarReservatorios() {
  const bombas = await this.service.getPumps();

  for (const bomba of bombas) {
    this.view.atualizarReservatorio(bomba);
  }
}

async atualizarHistorico() {
  const historico = await this.service.getHistory();

  this.historyView.render(historico);

  const novosStatus = new Map();

  for (const dosagem of historico) {
    const id = dosagem.comando_id;
    const anterior = this.statusDosagens.get(id);

    novosStatus.set(id, dosagem.status);

    if (
      this.historicoInicializado &&
      dosagem.tipo_disparo === "AGENDADO" &&
      anterior !== dosagem.status
    ) {
      if (dosagem.status === "CONCLUIDO") {
        this.notificarAgendamento(
          `${dosagem.nome_bomba}: dosagem agendada ` +
          `de ${Number(dosagem.volume_ml)} ml concluída.`
        );

      } else if (![
        "ENVIADO",
        "PENDENTE"
      ].includes(dosagem.status)) {
        this.notificarAgendamento(
          `${dosagem.nome_bomba}: ` +
          this.historyView.formatarStatus(
            dosagem.status
          )
        );
      }
    }
  }

  this.statusDosagens = novosStatus;
  this.historicoInicializado = true;
}

notificarAgendamento(mensagem) {
  const container = document.getElementById(
    "notificacoes-agendadas"
  );

  if (!container) return;

  const aviso = document.createElement("div");

  aviso.className = "notificacao-agendada";
  aviso.textContent = mensagem;

  container.append(aviso);

  setTimeout(() => {
    aviso.remove();
  }, 6000);
}

async monitorarDados() {
  const status = document.getElementById(
    "status-historico"
  );

  try {
    const resultados = await Promise.allSettled([
      this.atualizarReservatorios(),
      this.atualizarHistorico()
    ]);

    const falhou = resultados.some(
      resultado => resultado.status === "rejected"
    );

    if (status) {
      status.textContent = falhou
        ? "Falha na atualização. Dados podem estar desatualizados."
        : "Dados atualizados às " +
          new Date().toLocaleTimeString("pt-BR", {
            timeZone: "America/Recife"
          });
    }

    if (resultados[0].status === "rejected") {
      document.querySelectorAll(
        ".saldo-reservatorio strong"
      ).forEach(elemento => {
        elemento.textContent = "Saldo desatualizado";
      });
    }

  } catch (erro) {
    console.error(
      "Erro ao atualizar painel:",
      erro.message
    );

  } finally {
    setTimeout(() => {
      this.monitorarDados();
    }, 3000);
  }
}

  // Consulta periodicamente o status do dispositivo.
  async monitorarDispositivo() {
    try {
      const dados = await this.service.getDeviceStatus();

      this.dispositivoOnline =
        dados.online === true && dados.broker_online === true;

      if (this.dispositivoOnline) {
        this.atualizarIndicador("online", "Online");

      } else if (!dados.broker_online) {
        this.atualizarIndicador(
          "desconhecido",
          "MQTT desconectado"
        );

      } else if (dados.status === "offline") {
        this.atualizarIndicador("offline", "Offline");

      } else {
        this.atualizarIndicador(
          "desconhecido",
          "Aguardando dispositivo"
        );
      }

    } catch (erro) {
      this.dispositivoOnline = false;

      this.atualizarIndicador(
        "desconhecido",
        "Servidor indisponível"
      );

    } finally {
      this.atualizarBotoes();

      setTimeout(() => {
        this.monitorarDispositivo();
      }, 3000);
    }
  }

  // Atualiza o indicador no cabeçalho.
  atualizarIndicador(status, mensagem) {
    this.statusElement.classList.remove(
      "status-offline",
      "status-desconhecido"
    );

    if (status !== "online") {
      this.statusElement.classList.add(`status-${status}`);
    }

    this.statusElement.textContent = mensagem;
  }

  // Controla a disponibilidade dos botões.
  atualizarBotoes() {
    const formularios = this.container.querySelectorAll("form");

    formularios.forEach(formulario => {
      const ocupado = this.pendentes.has(formulario);

      const botaoDosar = formulario.querySelector(".dosar");
      const botaoAgendar = formulario.querySelector(".agendar");

      if (botaoDosar) {
        botaoDosar.disabled =
          ocupado || !this.dispositivoOnline;
      }

      if (botaoAgendar) {
        botaoAgendar.disabled = ocupado;
      }
    });
  }


async loadSchedules() {
  try {
    const agendamentos =
      await this.service.getSchedules();

    this.scheduleView.render(agendamentos);

  } catch (erro) {
    this.scheduleView.showError(
      "Não foi possível carregar os agendamentos."
    );
  }
}

async removeSchedule(botao) {
  const id = Number(botao.dataset.id);

  if (!Number.isInteger(id) || id <= 0) return;

  if (!window.confirm(
    "Deseja excluir este agendamento?"
  )) {
    return;
  }

  botao.disabled = true;

  try {
    await this.service.deleteSchedule(id);

    this.feedback.showMessage(
      "Agendamento excluído com sucesso!"
    );

    await this.loadSchedules();

  } catch (erro) {
    this.feedback.showMessage(
      erro.message
    );

  } finally {
    botao.disabled = false;
  }
}

  // Carrega as bombas cadastradas no banco de dados.
  async loadPumps() {
    this.container.textContent = "Carregando bombas...";

    try {
      const bombas = await this.service.getPumps();

      this.container.replaceChildren();

      if (bombas.length === 0) {
        this.container.textContent =
          "Nenhuma bomba ativa cadastrada.";

        return;
      }

      bombas.forEach(bomba => {
        this.view.render(bomba);
      });

      this.atualizarBotoes();

    } catch (erro) {
      console.error(erro);

      this.container.textContent =
        "Não foi possível carregar as bombas. Atualize a página após verificar o servidor.";

      this.feedback.showMessage(erro.message);
    }
  }

  // Executa dosagens manuais ou cadastra agendamentos.
  async execute(formulario, agendar) {
    if (this.pendentes.has(formulario)) return;

    if (!agendar && !this.dispositivoOnline) {
      this.feedback.showMessage(
        "Dispositivo indisponível. Dosagem não enviada."
      );

      return;
    }

    const { volume, horario } = formulario.elements;

    const valido = agendar
      ? formulario.reportValidity()
      : volume.reportValidity();

    if (!valido) return;

    const id = Number(formulario.dataset.bombaId);
    const quantidade = volume.valueAsNumber;
    const hora = horario.value;

    this.pendentes.add(formulario);
    formulario.setAttribute("aria-busy", "true");

    this.atualizarBotoes();

    try {
if (agendar) {
  const dias = Array.from(
    formulario.querySelectorAll(
      'input[name="dias_semana"]:checked'
    )
  ).map(input => Number(input.value));

  if (dias.length === 0) {
    throw new Error(
      "Selecione pelo menos um dia da semana."
    );
  }

  await this.service.scheduleDose(
    id,
    quantidade,
    hora,
    dias
  );

  this.feedback.showMessage(
    "Agendamento cadastrado com sucesso!"
  );

  await this.loadSchedules();

      } else {
        const comando = await this.service.doseNow(
          id,
          quantidade
        );

        if (!comando.comando_id) {
          throw new Error(
            "Comando sem identificador. Consulte o histórico antes de repetir."
          );
        }

        this.feedback.showMessage(
          `Bomba ${id}: aguardando confirmação do dispositivo...`,
          0
        );

        const dosagem =
          await this.service.waitForDoseConfirmation(
            comando.comando_id
          );

        switch (dosagem.status) {
          case "CONCLUIDO":
            this.feedback.showMessage(
              `Bomba ${id}: execução da dosagem confirmada pelo dispositivo!`
            );
            break;

          case "ERRO_DISPOSITIVO_OCUPADO":
            throw new Error(
              "O dispositivo está ocupado."
            );

          case "ERRO_PARAMETRO_INVALIDO":
            throw new Error(
              "O dispositivo rejeitou os parâmetros da dosagem."
            );

          case "ERRO_BOMBA_NAO_ENCONTRADA":
            throw new Error(
              "Bomba não reconhecida pelo dispositivo."
            );

case "FALHA_PUBLICACAO":
  throw new Error(
    "Não foi possível publicar o comando de dosagem."
  );

case "PUBLICACAO_INCERTA":
  throw new Error(
    "Publicação não confirmada. Verifique o histórico."
  );

case "SEM_CONFIRMACAO":
  throw new Error(
    "O dispositivo não confirmou a dosagem. Novas dosagens permanecem bloqueadas por segurança."
  );


          default:
            throw new Error(
              `Falha na dosagem: ${dosagem.status}`
            );
        }
      }

    } catch (erro) {
      console.error(erro);

      this.feedback.showMessage(
        erro.message || "Não foi possível concluir a operação."
      );

    } finally {
      this.pendentes.delete(formulario);
      formulario.removeAttribute("aria-busy");

      this.atualizarBotoes();
    }
  }

  // Cadastro de agendamentos demonstrativos
  adicionarAgendamento() {
    if (!this.formAgendamento.reportValidity()) return;

    const dados = new FormData(this.formAgendamento);
    const idBomba = Number(dados.get("bomba"));
    const volume = Number(dados.get("volume"));
    const horario = dados.get("horario");

    this.registrarAgendamento(idBomba, volume, horario);

    this.formAgendamento.reset();
    this.feedback.showMessage("Agendamento demonstrativo adicionado.");
  }

  // Registro de um agendamento
  registrarAgendamento(idBomba, volume, horario) {
    const bombas = {
      1: "Cálcio (Ca)",
      2: "Alcalinidade (KH)",
      3: "Magnésio (Mg)"
    };

    this.agendamentos.push({
      id: this.proximoId++,
      bombaId: idBomba,
      solucao: bombas[idBomba],
      volume,
      horario
    });

    this.agendamentos.sort((a, b) =>
      a.horario.localeCompare(b.horario)
    );

    this.renderizarAgendamentos();
  }

  // Exibição da lista de agendamentos
  renderizarAgendamentos() {
    this.listaAgendamentos.replaceChildren();

    if (this.agendamentos.length === 0) {
      const mensagem = document.createElement("p");
      mensagem.className = "mensagem-vazia";
      mensagem.textContent = "Nenhum agendamento cadastrado.";
      this.listaAgendamentos.append(mensagem);
      return;
    }

    this.agendamentos.forEach(agendamento => {
      const item = document.createElement("article");
      item.className = "item-agendamento";

      const informacoes = document.createElement("div");
      informacoes.className = "informacoes-agendamento";

      const solucao = document.createElement("strong");
      solucao.textContent = agendamento.solucao;

      const detalhes = document.createElement("span");
      detalhes.textContent = `${agendamento.volume} ml · ${agendamento.horario}`;

      const remover = document.createElement("button");
      remover.type = "button";
      remover.className = "remover-agendamento";
      remover.dataset.id = agendamento.id;
      remover.textContent = "Excluir";
      remover.setAttribute(
        "aria-label",
        `Excluir agendamento de ${agendamento.solucao}`
      );

      informacoes.append(solucao, detalhes);
      item.append(informacoes, remover);
      this.listaAgendamentos.append(item);
    });
  }

  // Exclusão de agendamentos
  removerAgendamento(id) {
    this.agendamentos = this.agendamentos.filter(
      item => item.id !== id
    );

    this.renderizarAgendamentos();
    this.feedback.showMessage("Agendamento demonstrativo removido.");
  }

  // Registro das dosagens no histórico
  registrarHistorico(id, volume) {
    const bombas = {
      1: "Cálcio (Ca)",
      2: "Alcalinidade (KH)",
      3: "Magnésio (Mg)"
    };

    this.historico.unshift({
      solucao: bombas[id],
      volume,
      data: new Date()
    });

    this.renderizarHistorico();
  }

  // Exibição do histórico
  renderizarHistorico() {
    this.listaHistorico.replaceChildren();

    if (this.historico.length === 0) {
      const mensagem = document.createElement("p");
      mensagem.className = "mensagem-vazia";
      mensagem.textContent = "Nenhuma dosagem registrada.";
      this.listaHistorico.append(mensagem);
      return;
    }

    this.historico.forEach(registro => {
      const item = document.createElement("article");
      item.className = "item-historico";

      const informacoes = document.createElement("div");
      informacoes.className = "informacoes-historico";

      const solucao = document.createElement("strong");
      solucao.textContent = registro.solucao;

      const detalhes = document.createElement("span");
      const data = registro.data.toLocaleDateString("pt-BR");
      const horario = registro.data.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit"
      });

      detalhes.textContent = `${registro.volume} ml · ${data} às ${horario}`;

      const status = document.createElement("span");
      status.className = "status-historico";
      status.textContent = "Simulação realizada";

      informacoes.append(solucao, detalhes);
      item.append(informacoes, status);
      this.listaHistorico.append(item);
    });
  }
}
