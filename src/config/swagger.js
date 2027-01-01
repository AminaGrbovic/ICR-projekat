import swaggerJsdoc from "swagger-jsdoc";
import path from "path";
import { fileURLToPath } from "node:url";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const json = (description, schema) => ({
  description,
  content: { "application/json": { schema } },
});
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const arrayOf = (name) => ({ type: "array", items: ref(name) });
const genericError = json("Error response", ref("Error"));
const validationError = json("Validation failed", ref("ValidationError"));
const databaseError = json("MongoDB is not connected", ref("Error"));

function operation(summary, tag, status, schema, options = {}) {
  const responses = {
    [status]: json(status === 201 ? "Created" : "Successful response", schema),
    429: genericError,
  };
  if (options.auth) {
    responses[401] = genericError;
    responses[403] = genericError;
    responses[503] = databaseError;
    responses[500] = genericError;
  } else {
    responses[503] = databaseError;
    responses[500] = genericError;
  }
  if (options.unauthorized) responses[401] = genericError;
  if (options.notFound) responses[404] = genericError;
  if (options.conflict) responses[409] = genericError;
  if (options.validation) responses[422] = validationError;

  const result = { summary, tags: [tag], responses };
  if (options.auth) result.security = [{ bearerAuth: [] }];
  if (options.id) {
    result.parameters = [
      {
        name: "id",
        in: "path",
        required: true,
        schema: { type: "integer" },
      },
    ];
  }
  if (options.body) {
    result.requestBody = {
      required: options.bodyRequired !== false,
      content: {
        "application/json": { schema: ref(options.body) },
        "application/x-www-form-urlencoded": { schema: ref(options.body) },
      },
    };
  }
  return result;
}

const auth = (summary, tag, status, schema, options = {}) =>
  operation(summary, tag, status, schema, { ...options, auth: true });

const paths = {
  "/": {
    get: {
      summary: "Express welcome message",
      tags: ["System"],
      responses: {
        200: {
          description: "HTML welcome message",
          content: {
            "text/html": {
              schema: { type: "string", example: "Express server je pokrenut!" },
            },
          },
        },
      },
    },
  },
  "/api/health": {
    get: {
      summary: "Check server health",
      tags: ["System"],
      responses: {
        200: json("Successful response", ref("Health")),
        429: genericError,
      },
    },
  },
  "/api/owners/register": {
    post: operation("Register an owner", "Authentication", 201, ref("RegistrationResult"), {
      body: "OwnerRegistration",
      validation: true,
    }),
  },
  "/api/login": {
    post: operation("Authenticate an administrator, active owner, or active veterinarian", "Authentication", 200, ref("LoginResult"), {
      body: "Credentials",
      validation: true,
      unauthorized: true,
    }),
  },
  "/api/public/vets-count": {
    get: auth("Count active veterinarians", "Veterinarians", 200, ref("Count")),
  },
  "/api/medicine": {
    get: auth("List medicines", "Medicines", 200, arrayOf("Medicine")),
    post: auth("Create a medicine (admin only)", "Medicines", 201, ref("Medicine"), {
      body: "MedicineInput",
      bodyRequired: false,
      validation: true,
    }),
  },
  "/api/medicine/{id}": {
    get: auth("Get a medicine by ID", "Medicines", 200, {
      allOf: [ref("Medicine")],
      nullable: true,
    }, { id: true }),
    put: auth("Update a medicine", "Medicines", 200, ref("Medicine"), {
      id: true,
      body: "MedicineInput",
      bodyRequired: false,
      notFound: true,
      validation: true,
    }),
    delete: auth("Delete a medicine", "Medicines", 200, ref("Message"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/owners": {
    get: auth("List active owners (admin only)", "Owners", 200, arrayOf("Owner")),
    post: auth("Create an owner (admin only)", "Owners", 201, ref("Owner"), {
      body: "OwnerRegistration",
      validation: true,
    }),
  },
  "/api/owners/me": {
    get: auth("Get the authenticated owner's profile", "Owners", 200, ref("Owner")),
    put: auth("Update the authenticated owner's profile", "Owners", 200, ref("Owner"), {
      body: "OwnerInput",
      bodyRequired: false,
      validation: true,
    }),
  },
  "/api/owners/{id}": {
    get: auth("Get an active owner by ID (admin only)", "Owners", 200, ref("Owner"), {
      id: true,
      notFound: true,
    }),
    put: auth("Update an active owner (admin only)", "Owners", 200, ref("Owner"), {
      id: true,
      body: "OwnerInput",
      bodyRequired: false,
      notFound: true,
      validation: true,
    }),
    delete: auth("Deactivate an owner and their active pets (admin only)", "Owners", 200, ref("Message"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/pets": {
    get: auth("List active pets belonging to the owner, or all pets for admin", "Pets", 200, arrayOf("Pet")),
    post: auth("Create a pet for the owner, or assign one as admin", "Pets", 201, ref("Pet"), {
      body: "PetInput",
      bodyRequired: false,
      validation: true,
    }),
  },
  "/api/pets/{id}": {
    get: auth("Get an active pet belonging to the owner, or any pet as admin", "Pets", 200, ref("Pet"), {
      id: true,
      notFound: true,
    }),
    put: auth("Update an active pet belonging to the owner, or any pet as admin", "Pets", 200, ref("Pet"), {
      id: true,
      body: "PetInput",
      bodyRequired: false,
      notFound: true,
      validation: true,
    }),
    delete: auth("Deactivate an active pet belonging to the owner, or any pet as admin", "Pets", 200, ref("Message"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/vets": {
    get: auth("List active veterinarians", "Veterinarians", 200, arrayOf("Vet")),
    post: auth("Create a veterinarian (admin only)", "Veterinarians", 201, ref("Vet"), {
      body: "VetInput",
      bodyRequired: false,
      validation: true,
    }),
  },
  "/api/vets/{id}": {
    get: auth("Get an active veterinarian by ID", "Veterinarians", 200, ref("Vet"), {
      id: true,
      notFound: true,
    }),
    put: auth("Update an active veterinarian (admin only)", "Veterinarians", 200, ref("Vet"), {
      id: true,
      body: "VetInput",
      bodyRequired: false,
      notFound: true,
      validation: true,
    }),
    delete: auth("Deactivate an active veterinarian (admin only)", "Veterinarians", 200, ref("Message"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/vets/{id}/account": {
    get: auth("Check whether a veterinarian has an account (admin only)", "Veterinarians", 200, ref("VetAccountInfo"), {
      id: true,
      notFound: true,
    }),
    post: auth("Create a veterinarian account (admin only)", "Veterinarians", 201, ref("VetAccountInfo"), {
      id: true,
      body: "VetAccountInput",
      validation: true,
      notFound: true,
      conflict: true,
    }),
  },
  "/api/logout": {
    post: auth("Revoke the current JWT token and end the protected session", "Authentication", 200, ref("Message")),
  },
  "/api/vet/me": {
    get: auth("Get the authenticated veterinarian's profile", "Veterinarian portal", 200, ref("VetProfile")),
  },
  "/api/vet/me/reservations": {
    get: auth("List reservations assigned to the authenticated veterinarian", "Veterinarian portal", 200, arrayOf("VetReservation")),
  },
  "/api/vet/me/reservations/{id}": {
    get: auth("Get an assigned reservation by ID", "Veterinarian portal", 200, ref("VetReservation"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/vet/me/password": {
    put: auth("Change the authenticated veterinarian's password", "Veterinarian portal", 200, ref("Message"), {
      body: "ChangePasswordInput",
      validation: true,
      notFound: true,
    }),
  },
  "/api/vet/medicines": {
    get: auth("Read the minimal medicine catalogue for examination prescriptions (active veterinarian only)", "Veterinarian portal", 200, arrayOf("MedicineSelection")),
  },
  "/api/examinations": {
    get: {
      ...auth("List examinations in the authenticated role's scope; owners see their pets, veterinarians their own records, administrators all records", "Examinations", 200, arrayOf("Examination"), {
        validation: true,
      }),
      parameters: [
        { name: "ljubimac_id", in: "query", schema: { type: "integer", minimum: 1 }, description: "Optional filter; owners may select only their own pets." },
        { name: "veterinar_id", in: "query", schema: { type: "integer", minimum: 1 }, description: "Administrator-only narrowing filter; ignored for other roles." },
        { name: "od", in: "query", schema: { type: "string", format: "date" }, description: "Optional inclusive start date (YYYY-MM-DD)." },
        { name: "do", in: "query", schema: { type: "string", format: "date" }, description: "Optional inclusive end date (YYYY-MM-DD)." },
      ],
    },
    post: auth("Record an examination for an assigned, confirmed appointment after its scheduled start; the examination and reservation completion are atomic", "Examinations", 201, ref("Examination"), {
      body: "ExaminationInput",
      validation: true,
      conflict: true,
      notFound: true,
    }),
  },
  "/api/examinations/{id}": {
    get: auth("Read an examination: owner of the pet, recording veterinarian, or administrator", "Examinations", 200, ref("Examination"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/pets/{id}/examinations": {
    get: auth("Read a pet's health history; veterinarians need a confirmed current or upcoming appointment for that pet", "Examinations", 200, arrayOf("Examination"), {
      id: true,
      notFound: true,
      validation: true,
    }),
  },
  "/api/reservations": {
    get: auth("List the owner's reservations, or all reservations for admin", "Reservations", 200, arrayOf("Reservation")),
    post: auth("Reserve an appointment for an owned pet, or any pet as admin", "Reservations", 201, ref("Reservation"), {
      body: "ReservationInput",
      validation: true,
    }),
  },
  "/api/reservations/{id}": {
    delete: auth("Cancel an owned reservation, or any reservation as admin", "Reservations", 200, ref("Message"), {
      id: true,
      notFound: true,
    }),
  },
  "/api/reservations/{id}/status": {
    patch: auth("Change a reservation status according to role and transition rules", "Reservations", 200, ref("Reservation"), {
      id: true,
      body: "ReservationStatusInput",
      validation: true,
      notFound: true,
    }),
  },
  "/api/notifications": {
    get: {
      ...auth("List notifications for the authenticated owner, veterinarian, or administrator", "Notifications", 200, ref("NotificationList"), {
        validation: true,
      }),
      parameters: [
        { name: "filter", in: "query", schema: { type: "string", enum: ["all", "unread"], default: "all" } },
        { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
        { name: "offset", in: "query", schema: { type: "integer", minimum: 0, maximum: 10000, default: 0 } },
      ],
    },
  },
  "/api/notifications/unread-count": {
    get: auth("Get the unread notification count, including due reminders", "Notifications", 200, ref("NotificationUnreadCount")),
  },
  "/api/notifications/read-all": {
    patch: auth("Mark all notifications belonging to the authenticated user as read", "Notifications", 200, ref("NotificationReadAllResult")),
  },
  "/api/notifications/{id}/read": {
    patch: {
      ...auth("Mark one notification belonging to the authenticated user as read", "Notifications", 200, ref("NotificationReadResult"), {
        id: true,
        notFound: true,
      }),
      parameters: [
        { name: "id", in: "path", required: true, schema: { type: "string", pattern: "^[a-fA-F0-9]{24}$" } },
      ],
    },
  },
};

const options = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "Veterinary clinic API",
      version: "1.0.0",
      description:
        "Laravel API migration. Database-backed endpoints return 503 until MongoDB is connected.",
    },
    servers: [{ url: "/" }],
    tags: [
      { name: "System" },
      { name: "Authentication" },
      { name: "Medicines" },
      { name: "Owners" },
      { name: "Pets" },
      { name: "Veterinarians" },
      { name: "Veterinarian portal" },
      { name: "Reservations" },
      { name: "Examinations" },
      { name: "Notifications" },
    ],
    paths,
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      },
      schemas: {
        Error: {
          type: "object",
          properties: { message: { type: "string" } },
          required: ["message"],
        },
        ValidationError: {
          type: "object",
          properties: {
            message: { type: "string", example: "The given data was invalid." },
            errors: { type: "object", additionalProperties: { type: "array", items: { type: "string" } } },
          },
          required: ["message", "errors"],
        },
        Message: {
          type: "object",
          properties: { message: { type: "string" } },
          required: ["message"],
        },
        Health: {
          type: "object",
          properties: { status: { type: "string", example: "ok" } },
          required: ["status"],
        },
        Count: {
          type: "object",
          properties: { count: { type: "integer" } },
          required: ["count"],
        },
        OwnerRegistration: {
          type: "object",
          required: ["ime", "prezime", "adresa", "tel", "email", "username", "password"],
          properties: {
            ime: { type: "string", maxLength: 255 },
            prezime: { type: "string", maxLength: 255 },
            adresa: { type: "string", maxLength: 255 },
            tel: { type: "string", maxLength: 10 },
            email: { type: "string", format: "email", maxLength: 255 },
            username: { type: "string", maxLength: 255 },
            password: { type: "string", minLength: 8, maxLength: 72, description: "Najviše 72 UTF-8 bajta." },
          },
        },
        Credentials: {
          type: "object",
          required: ["username", "password"],
          properties: {
            username: { type: "string" },
            password: { type: "string" },
          },
        },
        RegistrationResult: {
          type: "object",
          properties: {
            role: { type: "string", enum: ["owner"] },
            owner: {
              type: "object",
              properties: {
                vlasnik_id: { type: "integer" },
                ime: { type: "string" },
                prezime: { type: "string" },
                username: { type: "string" },
              },
            },
            token: { type: "string" },
          },
        },
        LoginResult: {
          type: "object",
          required: ["role", "token"],
          properties: {
            role: { type: "string", enum: ["admin", "owner", "vet"] },
            admin: { type: "object", properties: { admin_id: { type: "integer" }, username: { type: "string" } } },
            owner: {
              type: "object",
              properties: {
                vlasnik_id: { type: "integer" },
                username: { type: "string" },
                ime: { type: "string" },
                prezime: { type: "string" },
              },
            },
            vet: {
              type: "object",
              properties: {
                veterinar_id: { type: "integer" },
                username: { type: "string" },
                ime: { type: "string" },
                prezime: { type: "string" },
              },
            },
            token: { type: "string" },
          },
        },
        VetAccountInput: {
          type: "object",
          required: ["username", "password"],
          properties: {
            username: { type: "string", maxLength: 255 },
            password: { type: "string", minLength: 8, maxLength: 72, description: "Najviše 72 UTF-8 bajta." },
          },
        },
        VetAccountInfo: {
          type: "object",
          properties: {
            hasAccount: { type: "boolean" },
            veterinar_id: { type: "integer" },
            username: { type: "string" },
            createdAt: { type: "string", format: "date-time", nullable: true },
          },
        },
        VetProfile: {
          type: "object",
          properties: {
            veterinar_id: { type: "integer" },
            ime: { type: "string" },
            prezime: { type: "string" },
            username: { type: "string" },
            specijalizacija: { type: "string" },
            kontakt: { type: "string", nullable: true },
            status: { type: "integer", enum: [0, 1] },
          },
        },
        VetReservation: {
          type: "object",
          properties: {
            rezervacija_id: { type: "integer" },
            datum: { type: "string", format: "date-time" },
            status: { type: "string", enum: ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] },
            pet: {
              type: "object",
              nullable: true,
              properties: {
                ljubimac_id: { type: "integer" },
                ime: { type: "string" },
                vrsta: { type: "string" },
                kategorija: { type: "string", nullable: true },
                rasa: { type: "string", nullable: true },
                pol: { type: "string", nullable: true },
                datum_rodjenja: { type: "string", nullable: true },
                tezina: { type: "number", nullable: true },
              },
            },
            owner: {
              type: "object",
              nullable: true,
              properties: {
                ime: { type: "string" },
                prezime: { type: "string" },
              },
            },
          },
        },
        ChangePasswordInput: {
          type: "object",
          required: ["current_password", "new_password", "confirm_password"],
          properties: {
            current_password: { type: "string", maxLength: 72 },
            new_password: { type: "string", minLength: 8, maxLength: 72, description: "Najviše 72 UTF-8 bajta." },
            confirm_password: { type: "string", minLength: 8, maxLength: 72 },
          },
        },
        OwnerInput: {
          type: "object",
          properties: {
            ime: { type: "string" },
            prezime: { type: "string" },
            adresa: { type: "string" },
            tel: { type: "string" },
            email: { type: "string", format: "email" },
            username: { type: "string" },
          },
        },
        Owner: {
          allOf: [
            ref("OwnerInput"),
            {
              type: "object",
              properties: {
                vlasnik_id: { type: "integer" },
                status: { type: "integer", enum: [0, 1] },
              },
            },
          ],
        },
        PetInput: {
          type: "object",
          required: ["ime", "vrsta", "kategorija", "pol", "tezina"],
          properties: {
            ime: { type: "string" },
            vrsta: { type: "string" },
            kategorija: {
              type: "string",
              enum: ["Kućni ljubimci", "Egzotični ljubimci", "Domaće životinje"],
            },
            rasa: { type: "string", description: "Optional." },
            pol: { type: "string", enum: ["Mužjak", "Ženka"] },
            datum_rodjenja: { type: "string", format: "date", nullable: true, description: "Opciono kada je datum_rodjenja_nepoznat=true." },
            datum_rodjenja_nepoznat: { type: "boolean", default: false },
            tezina: { type: "number" },
            vlasnik_id: { type: "integer", description: "Required for admin; ignored for owner." },
          },
        },
        Pet: {
          allOf: [
            ref("PetInput"),
            {
              type: "object",
              properties: {
                ljubimac_id: { type: "integer" },
                status: { type: "integer", enum: [0, 1] },
              },
            },
          ],
        },
        VetInput: {
          type: "object",
          properties: {
            ime: { type: "string" },
            prezime: { type: "string" },
            specijalizacija: { type: "string" },
            kontakt: { type: "string" },
          },
        },
        Vet: {
          allOf: [
            ref("VetInput"),
            {
              type: "object",
              properties: {
                veterinar_id: { type: "integer" },
                status: { type: "integer", enum: [0, 1] },
              },
            },
          ],
        },
        MedicineInput: {
          type: "object",
          properties: {
            naziv: { type: "string" },
            cijena: { type: "number" },
          },
        },
        Medicine: {
          allOf: [
            ref("MedicineInput"),
            { type: "object", properties: { lijek_id: { type: "integer" } } },
          ],
        },
        MedicineSelection: {
          type: "object",
          required: ["lijek_id", "naziv"],
          properties: {
            lijek_id: { type: "integer", minimum: 1 },
            naziv: { type: "string" },
          },
          example: { lijek_id: 7, naziv: "Primjer lijeka" },
        },
        PrescribedMedicineInput: {
          type: "object",
          additionalProperties: false,
          required: ["lijek_id", "doza", "ucestalost", "trajanje"],
          properties: {
            lijek_id: { type: "integer", minimum: 1 },
            doza: { type: "string", maxLength: 100, description: "Dose and measurement unit, entered by the veterinarian." },
            ucestalost: { type: "string", maxLength: 100 },
            trajanje: { type: "string", maxLength: 100 },
            uputstva: { type: "string", maxLength: 1000 },
          },
        },
        PrescribedMedicine: {
          allOf: [
            ref("PrescribedMedicineInput"),
            { type: "object", properties: { naziv_lijeka: { type: "string", readOnly: true } } },
          ],
        },
        ExaminationInput: {
          type: "object",
          additionalProperties: false,
          required: ["rezervacija_id", "razlog_dolaska", "nalaz", "dijagnoza"],
          properties: {
            rezervacija_id: { type: "integer", minimum: 1, description: "Appointment selected by the veterinarian; pet, owner and veterinarian identifiers are derived by the backend." },
            razlog_dolaska: { type: "string", minLength: 1, maxLength: 500 },
            nalaz: { type: "string", minLength: 1, maxLength: 5000 },
            dijagnoza: { type: "string", minLength: 1, maxLength: 2000 },
            simptomi_i_anamneza: { type: "string", maxLength: 5000 },
            tezina: { type: "number", minimum: 0.01, maximum: 1000, description: "Measured for this examination only; does not change the pet profile." },
            temperatura: { type: "number", minimum: 25, maximum: 45, description: "Degrees Celsius." },
            napomene_o_terapiji: { type: "string", maxLength: 2000 },
            preporuke: { type: "string", maxLength: 3000 },
            datum_naredne_kontrole: { type: "string", format: "date", description: "Must not precede the examination date." },
            lijekovi: { type: "array", maxItems: 20, items: ref("PrescribedMedicineInput") },
          },
          example: {
            rezervacija_id: 42,
            razlog_dolaska: "Redovni pregled",
            nalaz: "Opšte stanje uredno.",
            dijagnoza: "Preventivni pregled",
            tezina: 4.75,
            lijekovi: [],
          },
        },
        Examination: {
          type: "object",
          properties: {
            pregled_id: { type: "integer", readOnly: true },
            rezervacija_id: { type: "integer", readOnly: true },
            ljubimac_id: { type: "integer", readOnly: true },
            veterinar_id: { type: "integer", readOnly: true },
            vlasnik_id: { type: "integer", readOnly: true },
            evidentirao_veterinar_id: { type: "integer", readOnly: true },
            datum_pregleda: { type: "string", format: "date-time", readOnly: true },
            razlog_dolaska: { type: "string" },
            nalaz: { type: "string" },
            dijagnoza: { type: "string" },
            simptomi_i_anamneza: { type: "string", nullable: true },
            tezina: { type: "number", nullable: true },
            temperatura: { type: "number", nullable: true },
            napomene_o_terapiji: { type: "string", nullable: true },
            preporuke: { type: "string", nullable: true },
            datum_naredne_kontrole: { type: "string", format: "date-time", nullable: true },
            lijekovi: { type: "array", items: ref("PrescribedMedicine") },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
            pet: { type: "object", nullable: true, properties: { ljubimac_id: { type: "integer" }, ime: { type: "string" }, vrsta: { type: "string" } } },
            veterinar: { type: "object", nullable: true, properties: { veterinar_id: { type: "integer" }, ime: { type: "string" }, prezime: { type: "string" } } },
            vlasnik: { type: "object", nullable: true, properties: { vlasnik_id: { type: "integer" }, ime: { type: "string" }, prezime: { type: "string" } } },
          },
          description: "Immutable medical record. Creating it is allowed only after the assigned appointment begins; PENDING, CANCELLED and NO_SHOW appointments are rejected. CONFIRMED appointments become COMPLETED in the same MongoDB transaction. Existing COMPLETED appointments can be recorded later if no examination exists.",
        },
        ReservationInput: {
          type: "object",
          required: ["datum", "veterinar_id", "ljubimac_id"],
          properties: {
            datum: { type: "string", format: "date-time" },
            veterinar_id: { type: "integer" },
            ljubimac_id: { type: "integer" },
          },
        },
        ReservationStatusInput: {
          type: "object",
          required: ["status"],
          properties: {
            status: { type: "string", enum: ["CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] },
          },
        },
        Reservation: {
          type: "object",
          properties: {
            rezervacija_id: { type: "integer" },
            datum: { type: "string", format: "date-time" },
            vlasnik_id: { type: "integer" },
            veterinar_id: { type: "integer" },
            ljubimac_id: { type: "integer" },
            status: { type: "string", enum: ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"] },
            cancelledAt: { type: "string", format: "date-time", nullable: true },
            statusChangedAt: { type: "string", format: "date-time", nullable: true },
            owner: { allOf: [ref("Owner")], nullable: true },
            pet: { allOf: [ref("Pet")], nullable: true },
            vet: { allOf: [ref("Vet")], nullable: true },
          },
        },
        Notification: {
          type: "object",
          required: ["notification_id", "type", "title", "description", "is_read", "createdAt"],
          properties: {
            notification_id: { type: "string", description: "Notification ObjectId." },
            type: { type: "string", enum: ["reservation_requested", "reservation_confirmed", "reservation_cancelled", "reservation_reminder_24h", "reservation_reminder_1h", "examination_recorded", "checkup_reminder"] },
            title: { type: "string", maxLength: 120 },
            description: { type: "string", maxLength: 500 },
            rezervacija_id: { type: "integer", nullable: true },
            ljubimac_id: { type: "integer", nullable: true },
            pregled_id: { type: "integer", nullable: true },
            is_read: { type: "boolean" },
            read_at: { type: "string", format: "date-time", nullable: true },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        NotificationList: {
          type: "object",
          required: ["notifications", "unreadCount", "total", "limit", "offset"],
          properties: {
            notifications: arrayOf("Notification"),
            unreadCount: { type: "integer" },
            total: { type: "integer" },
            limit: { type: "integer" },
            offset: { type: "integer" },
          },
        },
        NotificationUnreadCount: {
          type: "object",
          required: ["unreadCount"],
          properties: { unreadCount: { type: "integer" } },
        },
        NotificationReadResult: {
          type: "object",
          required: ["notification"],
          properties: { notification: ref("Notification") },
        },
        NotificationReadAllResult: {
          type: "object",
          required: ["modifiedCount"],
          properties: { modifiedCount: { type: "integer" } },
        },
      },
    },
  },
  apis: [path.join(currentDirectory, "../routes/*.js")],
};

export default swaggerJsdoc(options);
