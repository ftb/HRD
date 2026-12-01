"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import {
  Download,
  Code2,
  Terminal,
  Database,
  Layers,
  CheckCircle2,
  Copy,
  Check,
  ShieldCheck,
  BookOpen,
  FileCode,
  FolderGit2,
  Server,
  ExternalLink,
  Sparkles,
} from "lucide-react";

export function LaravelVersionView() {
  const { t } = useApp();
  const [selectedFile, setSelectedFile] = useState<string>("config/database.php");
  const [copied, setCopied] = useState<boolean>(false);

  const fileCategories: Record<string, { name: string; path: string; language: string; content: string }[]> = {
    "MariaDB Config & SQL": [
      {
        name: "config/database.php",
        path: "config/database.php",
        language: "php",
        content: `<?php

use Illuminate\Support\Str;

return [

    /*
    |--------------------------------------------------------------------------
    | Default Database Connection Name
    |--------------------------------------------------------------------------
    |
    | Opzione B uses MariaDB as its primary enterprise database engine.
    | Laravel 11 natively provides first-class support for the 'mariadb' driver.
    |
    */

    'default' => env('DB_CONNECTION', 'mariadb'),

    'connections' => [

        'mariadb' => [
            'driver' => 'mariadb',
            'url' => env('DB_URL'),
            'host' => env('DB_HOST', '127.0.0.1'),
            'port' => env('DB_PORT', '3306'),
            'database' => env('DB_DATABASE', 'talentforge_db'),
            'username' => env('DB_USERNAME', 'root'),
            'password' => env('DB_PASSWORD', ''),
            'unix_socket' => env('DB_SOCKET', ''),
            'charset' => env('DB_CHARSET', 'utf8mb4'),
            'collation' => env('DB_COLLATION', 'utf8mb4_unicode_ci'),
            'prefix' => '',
            'prefix_indexes' => true,
            'strict' => true,
            'engine' => 'InnoDB',
        ],

    ],

    'migrations' => [
        'table' => 'migrations',
        'update_date_on_publish' => true,
    ],

];`,
      },
      {
        name: ".env.example",
        path: ".env.example",
        language: "bash",
        content: `APP_NAME="TalentForge - Opzione B"
APP_ENV=local
APP_KEY=base64:u3GZ69rV0E4V0zL2LgYmK8T1mGfR6Q8P1nL2M3V4W5X=
APP_DEBUG=true
APP_TIMEZONE=Europe/Rome
APP_URL=http://localhost:8000
APP_LOCALE=it
APP_FALLBACK_LOCALE=en

LOG_CHANNEL=stack
LOG_LEVEL=debug

# Database configuration - MariaDB (Opzione B)
DB_CONNECTION=mariadb
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=talentforge_db
DB_USERNAME=root
DB_PASSWORD=
DB_CHARSET=utf8mb4
DB_COLLATION=utf8mb4_unicode_ci

SESSION_DRIVER=database
SESSION_LIFETIME=120`,
      },
      {
        name: "docker-compose.yml",
        path: "docker-compose.yml",
        language: "yaml",
        content: `services:
  mariadb:
    image: 'mariadb:10.11'
    container_name: 'talentforge-mariadb'
    restart: 'unless-stopped'
    environment:
      MYSQL_ROOT_PASSWORD: '\${DB_PASSWORD:-secret}'
      MYSQL_ROOT_HOST: "%"
      MYSQL_DATABASE: '\${DB_DATABASE:-talentforge_db}'
      MYSQL_USER: '\${DB_USERNAME:-talentforge_user}'
      MYSQL_PASSWORD: '\${DB_PASSWORD:-secret}'
      MYSQL_ALLOW_EMPTY_PASSWORD: 'yes'
    ports:
      - '\${FORWARD_DB_PORT:-3306}:3306'
    volumes:
      - 'talentforge-mariadb-data:/var/lib/mysql'
    networks:
      - talentforge-network

networks:
  talentforge-network:
    driver: bridge

volumes:
  talentforge-mariadb-data:
    driver: local`,
      },
      {
        name: "mariadb_opzione_b.sql",
        path: "database/mariadb_opzione_b.sql",
        language: "sql",
        content: `-- MariaDB Schema and Seed for Opzione B (HRDP & IDP)
CREATE DATABASE IF NOT EXISTS \`talentforge_db\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE \`talentforge_db\`;

-- 1. Departments Table
CREATE TABLE IF NOT EXISTS \`departments\` (
  \`id\` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  \`name\` VARCHAR(255) NOT NULL,
  \`code\` VARCHAR(50) NOT NULL UNIQUE,
  \`budget\` INT NOT NULL DEFAULT 25000,
  \`description\` TEXT NULL,
  \`icon\` VARCHAR(100) NOT NULL DEFAULT 'Briefcase',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Employees Table (with complete CV in MariaDB JSON)
CREATE TABLE IF NOT EXISTS \`employees\` (
  \`id\` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  \`name\` VARCHAR(255) NOT NULL,
  \`email\` VARCHAR(255) NOT NULL UNIQUE,
  \`password\` VARCHAR(255) NOT NULL,
  \`role\` VARCHAR(50) NOT NULL DEFAULT 'employee',
  \`preferred_language\` VARCHAR(10) NOT NULL DEFAULT 'it',
  \`department_id\` BIGINT UNSIGNED NULL,
  \`title\` VARCHAR(255) NOT NULL,
  \`level\` VARCHAR(50) NOT NULL DEFAULT 'Mid-Level',
  \`manager_id\` BIGINT UNSIGNED NULL,
  \`manager_name\` VARCHAR(255) NULL,
  \`avatar_url\` TEXT NULL,
  \`phone\` VARCHAR(50) NULL,
  \`location\` VARCHAR(100) NULL,
  \`linkedin_url\` VARCHAR(255) NULL,
  \`github_url\` VARCHAR(255) NULL,
  \`portfolio_url\` VARCHAR(255) NULL,
  \`work_experience\` LONGTEXT NULL CHECK (json_valid(\`work_experience\`)),
  \`education\` LONGTEXT NULL CHECK (json_valid(\`education\`)),
  \`certifications\` LONGTEXT NULL CHECK (json_valid(\`certifications\`)),
  \`skills\` LONGTEXT NULL CHECK (json_valid(\`skills\`)),
  \`spoken_languages\` LONGTEXT NULL CHECK (json_valid(\`spoken_languages\`)),
  \`status\` VARCHAR(50) NOT NULL DEFAULT 'active',
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT \`fk_employees_dept\` FOREIGN KEY (\`department_id\`) REFERENCES \`departments\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`fk_employees_mgr\` FOREIGN KEY (\`manager_id\`) REFERENCES \`employees\` (\`id\`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Development Plans (70-20-10 Model)
CREATE TABLE IF NOT EXISTS \`development_plans\` (
  \`id\` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  \`employee_id\` BIGINT UNSIGNED NOT NULL,
  \`title\` VARCHAR(255) NOT NULL,
  \`period\` VARCHAR(100) NOT NULL DEFAULT 'Annual 2026',
  \`target_role\` VARCHAR(255) NOT NULL,
  \`status\` VARCHAR(50) NOT NULL DEFAULT 'in_progress',
  \`priority\` VARCHAR(50) NOT NULL DEFAULT 'medium',
  \`budget_allocated\` INT NOT NULL DEFAULT 2000,
  \`budget_spent\` INT NOT NULL DEFAULT 0,
  \`completion_percentage\` INT NOT NULL DEFAULT 0,
  \`manager_signoff\` TINYINT(1) NOT NULL DEFAULT 0,
  \`employee_signoff\` TINYINT(1) NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT \`fk_plans_user\` FOREIGN KEY (\`employee_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Plan Goals Table (70% Experiential, 20% Social, 10% Formal)
CREATE TABLE IF NOT EXISTS \`plan_goals\` (
  \`id\` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  \`plan_id\` BIGINT UNSIGNED NOT NULL,
  \`title\` VARCHAR(255) NOT NULL,
  \`framework_category\` VARCHAR(50) NOT NULL, -- experiential_70, social_20, formal_10
  \`description\` TEXT NULL,
  \`target_date\` VARCHAR(50) NULL,
  \`status\` VARCHAR(50) NOT NULL DEFAULT 'not_started',
  \`priority\` VARCHAR(50) NOT NULL DEFAULT 'medium',
  \`estimated_hours\` INT NOT NULL DEFAULT 10,
  \`cost\` INT NOT NULL DEFAULT 0,
  \`created_at\` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT \`fk_goals_plan\` FOREIGN KEY (\`plan_id\`) REFERENCES \`development_plans\` (\`id\`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
      },
    ],
    Models: [
      {
        name: "DevelopmentPlan.php",
        path: "app/Models/DevelopmentPlan.php",
        language: "php",
        content: `<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DevelopmentPlan extends Model
{
    use HasFactory;

    protected $fillable = [
        'employee_id',
        'title',
        'period',
        'target_role',
        'status', // 'draft', 'in_progress', 'under_review', 'completed', 'needs_attention'
        'priority', // 'high', 'medium', 'low'
        'career_vision',
        'strengths',
        'areas_for_growth',
        'budget_allocated',
        'budget_spent',
        'mentor_name',
        'mentor_title',
        'completion_percentage',
        'start_date',
        'target_completion_date',
        'manager_signoff',
        'employee_signoff',
    ];

    protected $casts = [
        'manager_signoff' => 'boolean',
        'employee_signoff' => 'boolean',
        'budget_allocated' => 'integer',
        'budget_spent' => 'integer',
        'completion_percentage' => 'integer',
    ];

    public function employee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'employee_id');
    }

    public function goals(): HasMany
    {
        return $this->hasMany(PlanGoal::class, 'plan_id');
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(PlanReview::class, 'plan_id')->orderBy('review_date', 'desc');
    }

    /**
     * Recalculates completion percentage and spent budget from 70-20-10 goals
     */
    public function recalculateProgress(): void
    {
        $goals = $this->goals;
        $total = $goals->count();
        $completed = $goals->where('status', 'completed')->count();

        $this->completion_percentage = $total > 0 ? (int) round(($completed / $total) * 100) : 0;
        $this->budget_spent = (int) $goals->sum('cost');
        $this->save();
    }
}`,
      },
      {
        name: "PlanGoal.php",
        path: "app/Models/PlanGoal.php",
        language: "php",
        content: `<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlanGoal extends Model
{
    use HasFactory;

    protected $fillable = [
        'plan_id',
        'title',
        'framework_category', // 'experiential_70', 'social_20', 'formal_10'
        'description',
        'target_date',
        'status', // 'not_started', 'in_progress', 'completed'
        'priority', // 'high', 'medium', 'low'
        'success_criteria',
        'evidence_notes',
        'estimated_hours',
        'cost',
    ];

    protected $casts = [
        'estimated_hours' => 'integer',
        'cost' => 'integer',
    ];

    public function plan(): BelongsTo
    {
        return $this->belongsTo(DevelopmentPlan::class, 'plan_id');
    }
}`,
      },
      {
        name: "User.php",
        path: "app/Models/User.php",
        language: "php",
        content: `<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
        'role', // 'administrator', 'hr_director', 'manager', 'employee'
        'preferred_language', // 'it', 'en', 'es', 'fr', 'de'
        'department_id',
        'title',
        'level',
        'manager_id',
        'manager_name',
        'avatar_url',
        'hire_date',
        'bio',
        'phone',
        'location',
        'linkedin_url',
        'github_url',
        'portfolio_url',
        'work_experience', // JSON
        'education', // JSON
        'certifications', // JSON
        'skills', // JSON
        'spoken_languages', // JSON
        'status',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'email_verified_at' => 'datetime',
        'password' => 'hashed',
        'work_experience' => 'array',
        'education' => 'array',
        'certifications' => 'array',
        'skills' => 'array',
        'spoken_languages' => 'array',
    ];

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    public function developmentPlans(): HasMany
    {
        return $this->hasMany(DevelopmentPlan::class, 'employee_id');
    }

    public function competencies(): HasMany
    {
        return $this->hasMany(EmployeeCompetency::class, 'employee_id');
    }

    public function isAdministrator(): bool
    {
        return $this->role === 'administrator';
    }
}`,
      },
    ],
    Migrations: [
      {
        name: "create_development_plans_table.php",
        path: "database/migrations/2024_01_01_000005_create_development_plans_table.php",
        language: "php",
        content: `<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('development_plans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('employee_id')->constrained('users')->cascadeOnDelete();
            $table->string('title');
            $table->string('period'); // e.g., 'Annual 2026', 'H1 2026'
            $table->string('target_role');
            $table->string('status')->default('in_progress'); // draft, in_progress, under_review, completed, needs_attention
            $table->string('priority')->default('medium'); // high, medium, low
            $table->text('career_vision')->nullable();
            $table->text('strengths')->nullable();
            $table->text('areas_for_growth')->nullable();
            $table->integer('budget_allocated')->default(2000);
            $table->integer('budget_spent')->default(0);
            $table->string('mentor_name')->nullable();
            $table->string('mentor_title')->nullable();
            $table->integer('completion_percentage')->default(0);
            $table->string('start_date')->nullable();
            $table->string('target_completion_date')->nullable();
            $table->boolean('manager_signoff')->default(false);
            $table->boolean('employee_signoff')->default(false);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('development_plans');
    }
};`,
      },
      {
        name: "create_plan_goals_table.php",
        path: "database/migrations/2024_01_01_000006_create_plan_goals_table.php",
        language: "php",
        content: `<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('plan_goals', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->constrained('development_plans')->cascadeOnDelete();
            $table->string('title');
            $table->string('framework_category'); // experiential_70, social_20, formal_10
            $table->text('description')->nullable();
            $table->string('target_date')->nullable();
            $table->string('status')->default('not_started'); // not_started, in_progress, completed
            $table->string('priority')->default('medium'); // low, medium, high
            $table->text('success_criteria')->nullable();
            $table->text('evidence_notes')->nullable();
            $table->integer('estimated_hours')->default(10);
            $table->integer('cost')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('plan_goals');
    }
};`,
      },
    ],
    Controllers: [
      {
        name: "DevelopmentPlanController.php",
        path: "app/Http/Controllers/DevelopmentPlanController.php",
        language: "php",
        content: `<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use App\Models\DevelopmentPlan;
use App\Models\PlanGoal;
use Illuminate\Support\Facades\Auth;

class DevelopmentPlanController extends Controller
{
    public function index(Request $request)
    {
        $query = DevelopmentPlan::with(['employee.department', 'goals']);

        $user = Auth::user();
        if ($user && $user->role === 'employee') {
            $query->where('employee_id', $user->id);
        }

        if ($request->filled('department_id') && $request->department_id !== 'all') {
            $query->whereHas('employee', fn($q) => $q->where('department_id', $request->department_id));
        }

        if ($request->filled('status') && $request->status !== 'all') {
            $query->where('status', $request->status);
        }

        $plans = $query->orderBy('updated_at', 'desc')->get();

        if ($request->wantsJson() || $request->is('api/*')) {
            return response()->json($plans);
        }

        return view('plans.index', compact('plans'));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'employee_id' => 'required|exists:users,id',
            'title' => 'required|string',
            'target_role' => 'required|string',
            'period' => 'nullable|string',
            'budget_allocated' => 'nullable|integer',
            'goals' => 'nullable|array',
        ]);

        $plan = DevelopmentPlan::create($validated);

        if (!empty($validated['goals'])) {
            foreach ($validated['goals'] as $g) {
                PlanGoal::create(array_merge($g, ['plan_id' => $plan->id, 'status' => 'not_started']));
            }
            $plan->recalculateProgress();
        }

        return response()->json($plan->load('goals'), 201);
    }
}`,
      },
      {
        name: "AdminController.php",
        path: "app/Http/Controllers/Admin/AdminController.php",
        language: "php",
        content: `<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use App\Models\CareerBlueprint;
use App\Models\TargetRole;
use App\Models\Department;
use App\Models\SystemSetting;

class AdminController extends Controller
{
    public function index(Request $request)
    {
        $blueprints = CareerBlueprint::all();
        $targets = TargetRole::all();
        $departments = Department::all();
        $settings = SystemSetting::all();

        if ($request->wantsJson()) {
            return response()->json(compact('blueprints', 'targets', 'departments', 'settings'));
        }

        return view('admin.index', compact('blueprints', 'targets', 'departments', 'settings'));
    }

    public function storeBlueprint(Request $request): JsonResponse
    {
        $blueprint = CareerBlueprint::create($request->all());
        return response()->json($blueprint, 201);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        if ($request->has('default_language')) {
            SystemSetting::set('default_language', $request->default_language, 'Default platform language');
        }
        return response()->json(['success' => true]);
    }
}`,
      },
    ],
    Seeders: [
      {
        name: "DatabaseSeeder.php",
        path: "database/seeders/DatabaseSeeder.php",
        language: "php",
        content: `<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use App\Models\Department;
use App\Models\User;
use App\Models\Competency;
use App\Models\DevelopmentPlan;
use App\Models\PlanGoal;
use App\Models\PlanReview;
use App\Models\SystemSetting;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $eng = Department::create(['name' => 'Engineering & Tech', 'code' => 'ENG', 'budget' => 45000]);
        $hr = Department::create(['name' => 'People & Talent (HR)', 'code' => 'HR', 'budget' => 28000]);

        // Administrator User (Sophia Thorne)
        User::create([
            'name' => 'Sophia Thorne',
            'email' => 'admin@company.internal',
            'password' => Hash::make('password123'),
            'role' => 'administrator',
            'preferred_language' => 'it',
            'department_id' => $hr->id,
            'title' => 'Enterprise System Administrator',
            'level' => 'Director',
        ]);

        // HR Director (Elena Rostova)
        User::create([
            'name' => 'Elena Rostova',
            'email' => 'elena.rostova@company.internal',
            'password' => Hash::make('password123'),
            'role' => 'hr_director',
            'department_id' => $hr->id,
            'title' => 'Director of People & Talent',
        ]);

        // Employee with 70-20-10 Plan on MariaDB (Alex Rivera)
        $alex = User::create([
            'name' => 'Alex Rivera',
            'email' => 'alex.rivera@company.internal',
            'password' => Hash::make('password123'),
            'role' => 'employee',
            'department_id' => $eng->id,
            'title' => 'Senior Fullstack Engineer',
            'skills' => ['TypeScript', 'PHP & Laravel', 'Node.js', 'MariaDB', 'AWS Cloud Architecture'],
        ]);

        $plan = DevelopmentPlan::create([
            'employee_id' => $alex->id,
            'title' => '2026 Technical Lead Trajectory',
            'target_role' => 'Staff Engineer / Technical Lead',
            'period' => 'H1 2026',
            'status' => 'in_progress',
            'budget_allocated' => 2500,
        ]);

        // 70-20-10 Goals
        PlanGoal::create(['plan_id' => $plan->id, 'title' => 'Lead architecture overhaul', 'framework_category' => 'experiential_70', 'status' => 'in_progress']);
        PlanGoal::create(['plan_id' => $plan->id, 'title' => '1-on-1 mentorship', 'framework_category' => 'social_20', 'status' => 'completed']);
        PlanGoal::create(['plan_id' => $plan->id, 'title' => 'AWS Certified Solutions Architect', 'framework_category' => 'formal_10', 'status' => 'completed', 'cost' => 850]);

        $plan->recalculateProgress();
        SystemSetting::set('default_language', 'it');
    }
}`,
      },
    ],
    Routes: [
      {
        name: "routes/web.php",
        path: "routes/web.php",
        language: "php",
        content: `<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\DevelopmentPlanController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\Admin\AdminController;

Route::get('/', fn() => redirect()->route('plans.index'));

Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
Route::post('/login', [AuthController::class, 'login'])->name('login.post');
Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

Route::middleware(['web'])->group(function () {
    Route::get('/plans', [DevelopmentPlanController::class, 'index'])->name('plans.index');
    Route::get('/plans/{id}', [DevelopmentPlanController::class, 'show'])->name('plans.show');
    Route::get('/profile', [ProfileController::class, 'show'])->name('profile.show');
    Route::put('/profile', [ProfileController::class, 'update'])->name('profile.update');

    // Administrator Only
    Route::middleware([\App\Http\Middleware\EnsureUserIsAdministrator::class])
        ->prefix('admin')->name('admin.')->group(function () {
            Route::get('/', [AdminController::class, 'index'])->name('index');
            Route::post('/blueprints', [AdminController::class, 'storeBlueprint'])->name('blueprints.store');
            Route::post('/settings', [AdminController::class, 'updateSettings'])->name('settings.update');
        });
});`,
      },
    ],
  };

  const allFiles = Object.values(fileCategories).flat();
  const currentFile = allFiles.find((f) => f.name === selectedFile) || allFiles[0];

  const handleCopyCode = () => {
    navigator.clipboard.writeText(currentFile.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Top Hero Banner */}
      <div className="bg-gradient-to-r from-teal-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-teal-800/40 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-teal-600/30 text-teal-300 border border-teal-500/40 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
              Laravel 11 &bull; MariaDB 10.11+ LTS &bull; PHP 8.2+ &bull; Eloquent ORM
            </span>
            <span className="text-xs text-slate-400">Opzione B: Piani di Sviluppo Risorse Umane</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">{t.laravelTitle}</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">{t.laravelSubtitle}</p>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 shrink-0">
          <a
            href="/downloads/mariadb_opzione_b.sql"
            download="mariadb_opzione_b.sql"
            className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 transition flex items-center gap-2 cursor-pointer"
            title="Download MariaDB database dump"
          >
            <Database className="w-4 h-4 text-teal-300" />
            <span>MariaDB Dump (.SQL)</span>
          </a>

          <a
            href="/downloads/laravel-opzione-b.zip"
            download="laravel-opzione-b.zip"
            className="px-5 py-3 rounded-2xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-lg shadow-teal-600/30 transition flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{t.downloadLaravelZip}</span>
          </a>
        </div>
      </div>

      {/* Feature Architecture Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
          <div className="p-2 w-fit rounded-xl bg-teal-50 text-teal-600">
            <Database className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">MariaDB 10.11+ / 11.x</h3>
          <p className="text-slate-600 leading-relaxed">
            Driver nativo <code>mariadb</code> in <code>config/database.php</code> con charset <code>utf8mb4</code> e collation <code>utf8mb4_unicode_ci</code>, più container <code>docker-compose.yml</code>.
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
          <div className="p-2 w-fit rounded-xl bg-indigo-50 text-indigo-600">
            <Layers className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">Modello 70-20-10</h3>
          <p className="text-slate-600 leading-relaxed">
            Obiettivi suddivisi in <code>experiential_70</code>, <code>social_20</code> e <code>formal_10</code> con ricalcolo automatico di avanzamento e budget formativo.
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
          <div className="p-2 w-fit rounded-xl bg-purple-50 text-purple-600">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">Ruoli & Gatekeeper</h3>
          <p className="text-slate-600 leading-relaxed">
            Middleware <code>EnsureUserIsAdministrator</code> per proteggere l&apos;area <code>/admin</code> (riservata al ruolo <code>administrator</code>).
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
          <div className="p-2 w-fit rounded-xl bg-blue-50 text-blue-600">
            <FileCode className="w-4 h-4" />
          </div>
          <h3 className="font-bold text-slate-900 text-sm">Curriculum Vitae</h3>
          <p className="text-slate-600 leading-relaxed">
            Attributi JSON strutturati su <code>User</code> (esperienze lavorative, istruzione, certificazioni, skill e lingue parlate).
          </p>
        </div>
      </div>

      {/* Interactive Code Explorer */}
      <div className="bg-slate-900 text-slate-100 rounded-3xl border border-slate-800 shadow-2xl overflow-hidden">
        {/* Explorer Header */}
        <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-red-500" />
              <span className="w-3 h-3 rounded-full bg-amber-500" />
              <span className="w-3 h-3 rounded-full bg-emerald-500" />
            </div>
            <div className="h-4 w-px bg-slate-800" />
            <span className="text-xs font-mono text-slate-400">laravel/{currentFile.path}</span>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copiato!" : "Copia Codice"}</span>
          </button>
        </div>

        {/* Explorer Layout: Sidebar + Code Window */}
        <div className="grid grid-cols-1 md:grid-cols-12 min-h-[500px]">
          {/* File Tree Sidebar */}
          <div className="md:col-span-4 bg-slate-950/70 border-r border-slate-800 p-4 space-y-4 text-xs font-mono">
            {Object.entries(fileCategories).map(([catName, files]) => (
              <div key={catName} className="space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block px-2">
                  {catName}
                </span>
                <div className="space-y-0.5">
                  {files.map((file) => (
                    <button
                      key={file.name}
                      type="button"
                      onClick={() => setSelectedFile(file.name)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2 transition ${
                        selectedFile === file.name
                          ? "bg-teal-600/20 text-teal-300 font-bold border border-teal-500/30"
                          : "text-slate-400 hover:text-white hover:bg-slate-900"
                      }`}
                    >
                      <FileCode className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                      <span className="truncate">{file.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Code Viewer Panel */}
          <div className="md:col-span-8 p-6 overflow-x-auto text-xs font-mono leading-relaxed bg-slate-900/90 text-slate-200">
            <pre className="whitespace-pre">
              <code>{currentFile.content}</code>
            </pre>
          </div>
        </div>
      </div>

      {/* Installation & Execution Guide */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-4 text-xs">
        <div className="flex items-center gap-2">
          <Terminal className="w-5 h-5 text-teal-600" />
          <h3 className="font-bold text-slate-900 text-base">Come Avviare la Versione Laravel di Opzione B con MariaDB</h3>
        </div>

        <div className="bg-slate-900 text-slate-200 p-4 rounded-2xl font-mono text-xs space-y-2 overflow-x-auto">
          <p className="text-slate-500"># 1. Spostarsi nella cartella laravel o estrarre lo ZIP scaricato</p>
          <p className="text-emerald-400">cd laravel</p>
          <p className="text-slate-500"># 2. Avviare il container MariaDB dedicato (oppure usare MariaDB locale)</p>
          <p className="text-emerald-400">docker compose up -d</p>
          <p className="text-slate-500"># 3. Installare le dipendenze Composer</p>
          <p className="text-emerald-400">composer install</p>
          <p className="text-slate-500"># 4. Configurare l&apos;ambiente per MariaDB e generare la chiave</p>
          <p className="text-emerald-400">cp .env.example .env && php artisan key:generate</p>
          <p className="text-slate-500"># 5. Eseguire le 11 migrazioni e il seeder di Opzione B su MariaDB</p>
          <p className="text-emerald-400">php artisan migrate --seed</p>
          <p className="text-slate-500"># 6. Avviare il server Laravel</p>
          <p className="text-emerald-400">php artisan serve</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-900 block">Amministratore</span>
            <span className="text-slate-500">admin@company.internal</span>
            <span className="text-indigo-600 block text-[11px] font-semibold">password: password123</span>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-900 block">Direttore HR</span>
            <span className="text-slate-500">elena.rostova@company.internal</span>
            <span className="text-indigo-600 block text-[11px] font-semibold">password: password123</span>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="font-bold text-slate-900 block">Dipendente (Alex)</span>
            <span className="text-slate-500">alex.rivera@company.internal</span>
            <span className="text-indigo-600 block text-[11px] font-semibold">password: password123</span>
          </div>
        </div>
      </div>
    </div>
  );
}
