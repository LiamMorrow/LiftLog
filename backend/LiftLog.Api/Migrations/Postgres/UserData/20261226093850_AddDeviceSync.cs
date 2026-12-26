using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace LiftLog.Api.Migrations.Postgres.UserData
{
    /// <inheritdoc />
    public partial class AddDeviceSync : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "device_sync_devices",
                columns: table => new
                {
                    id = table.Column<string>(type: "text", nullable: false),
                    hashed_secret = table.Column<string>(type: "text", nullable: false),
                    hashed_inbox_token = table.Column<string>(type: "text", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_connected = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_sync_devices", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "device_sync_inbox_messages",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    device_id = table.Column<string>(type: "text", nullable: false),
                    replace_key = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: true),
                    encrypted_message = table.Column<byte[]>(type: "bytea", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_device_sync_inbox_messages", x => x.id);
                    table.ForeignKey(
                        name: "fk_device_sync_inbox_messages_device_sync_devices_device_id",
                        column: x => x.device_id,
                        principalTable: "device_sync_devices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_device_sync_devices_last_connected",
                table: "device_sync_devices",
                column: "last_connected");

            migrationBuilder.CreateIndex(
                name: "ix_device_sync_inbox_messages_device_id_replace_key",
                table: "device_sync_inbox_messages",
                columns: new[] { "device_id", "replace_key" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "device_sync_inbox_messages");

            migrationBuilder.DropTable(
                name: "device_sync_devices");
        }
    }
}
